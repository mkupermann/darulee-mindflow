//! Serving asset bytes to the web view, including HTTP range requests,
//! which WebKit needs to seek in audio and video.

/// Status code, `Content-Range` value (if partial) and body.
pub struct Served {
    pub status: u16,
    pub content_range: Option<String>,
    pub body: Vec<u8>,
}

/// What a request with an optional `Range: bytes=a-b` header asks of `len` bytes.
enum Plan {
    Whole,
    /// First and last byte, both inside the content.
    Part(u64, u64),
    Unsatisfiable,
}

fn plan(len: u64, range: Option<&str>) -> Plan {
    let Some(spec) = range.and_then(|r| r.trim().strip_prefix("bytes=")) else {
        return Plan::Whole;
    };
    let (a, b) = spec.split_once('-').unwrap_or((spec, ""));
    let (start, end) = match (a.trim().parse::<u64>().ok(), b.trim().parse::<u64>().ok()) {
        (Some(s), Some(e)) => (s, e.min(len.saturating_sub(1))),
        (Some(s), None) => (s, len.saturating_sub(1)),
        // "bytes=-500": the last 500 bytes
        (None, Some(n)) => (len.saturating_sub(n), len.saturating_sub(1)),
        (None, None) => return Plan::Whole,
    };
    if len == 0 || start > end || start >= len {
        Plan::Unsatisfiable
    } else {
        Plan::Part(start, end)
    }
}

fn unsatisfiable(len: u64) -> Served {
    Served {
        status: 416,
        content_range: Some(format!("bytes */{len}")),
        body: Vec::new(),
    }
}

/// Answers a request for `bytes` with an optional `Range: bytes=a-b` header.
pub fn serve(bytes: &[u8], range: Option<&str>) -> Served {
    let len = bytes.len() as u64;
    match plan(len, range) {
        Plan::Whole => Served {
            status: 200,
            content_range: None,
            body: bytes.to_vec(),
        },
        Plan::Part(start, end) => Served {
            status: 206,
            content_range: Some(format!("bytes {start}-{end}/{len}")),
            body: bytes[start as usize..=end as usize].to_vec(),
        },
        Plan::Unsatisfiable => unsatisfiable(len),
    }
}

/// Answers a request for a file on disk; with a range only that part is read,
/// so seeking in a long video does not load the whole file.
pub fn serve_file(path: &std::path::Path, range: Option<&str>) -> std::io::Result<Served> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = std::fs::File::open(path)?;
    let len = file.metadata()?.len();
    Ok(match plan(len, range) {
        Plan::Whole => {
            let mut body = Vec::with_capacity(len as usize);
            file.read_to_end(&mut body)?;
            Served {
                status: 200,
                content_range: None,
                body,
            }
        }
        Plan::Part(start, end) => {
            let mut body = vec![0; (end - start + 1) as usize];
            file.seek(SeekFrom::Start(start))?;
            file.read_exact(&mut body)?;
            Served {
                status: 206,
                content_range: Some(format!("bytes {start}-{end}/{len}")),
                body,
            }
        }
        Plan::Unsatisfiable => unsatisfiable(len),
    })
}

/// The path in a URL as text: `%C3%BC` → `ü`. Bytes that are no UTF-8 give `None`.
pub fn percent_decode(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = text.get(i + 1..i + 3)?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_are_served_in_parts() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("f.bin");
        std::fs::write(&path, b"0123456789").unwrap();
        let full = serve_file(&path, None).unwrap();
        assert_eq!(
            (full.status, full.body.as_slice(), full.content_range),
            (200, &b"0123456789"[..], None)
        );
        let part = serve_file(&path, Some("bytes=2-4")).unwrap();
        assert_eq!(
            (
                part.status,
                part.body.as_slice(),
                part.content_range.as_deref()
            ),
            (206, &b"234"[..], Some("bytes 2-4/10"))
        );
        let all = serve_file(&path, Some("bytes=0-")).unwrap();
        assert_eq!(
            (all.status, all.body.len(), all.content_range.as_deref()),
            (206, 10, Some("bytes 0-9/10"))
        );
        assert_eq!(serve_file(&path, Some("bytes=-3")).unwrap().body, b"789");
        let beyond = serve_file(&path, Some("bytes=20-")).unwrap();
        assert_eq!(
            (beyond.status, beyond.content_range.as_deref()),
            (416, Some("bytes */10"))
        );
        std::fs::write(&path, b"").unwrap();
        assert_eq!(serve_file(&path, None).unwrap().status, 200);
        assert!(serve_file(&dir.path().join("fehlt"), None).is_err());
    }

    #[test]
    fn url_paths_are_decoded() {
        assert_eq!(
            percent_decode("Ordner/%C3%9Cbersicht%20neu.pdf").as_deref(),
            Some("Ordner/Übersicht neu.pdf")
        );
        assert_eq!(percent_decode("a%2"), None);
        assert_eq!(percent_decode("a%FF"), None);
    }

    #[test]
    fn ranges() {
        let data = b"0123456789";
        let full = serve(data, None);
        assert_eq!((full.status, full.body.len()), (200, 10));
        let part = serve(data, Some("bytes=2-4"));
        assert_eq!(
            (
                part.status,
                part.body.as_slice(),
                part.content_range.as_deref()
            ),
            (206, &b"234"[..], Some("bytes 2-4/10"))
        );
        assert_eq!(serve(data, Some("bytes=7-")).body, b"789");
        assert_eq!(serve(data, Some("bytes=-3")).body, b"789");
        assert_eq!(serve(data, Some("bytes=8-99")).body, b"89");
        assert_eq!(serve(data, Some("bytes=20-")).status, 416);
        assert_eq!(serve(b"", Some("bytes=0-")).status, 416);
    }
}
