//! Serving asset bytes to the web view, including HTTP range requests,
//! which WebKit needs to seek in audio and video.

/// Status code, `Content-Range` value (if partial) and body.
pub struct Served {
    pub status: u16,
    pub content_range: Option<String>,
    pub body: Vec<u8>,
}

/// Answers a request for `bytes` with an optional `Range: bytes=a-b` header.
pub fn serve(bytes: &[u8], range: Option<&str>) -> Served {
    let len = bytes.len() as u64;
    let Some(spec) = range.and_then(|r| r.trim().strip_prefix("bytes=")) else {
        return Served {
            status: 200,
            content_range: None,
            body: bytes.to_vec(),
        };
    };
    let (a, b) = spec.split_once('-').unwrap_or((spec, ""));
    let (start, end) = match (a.trim().parse::<u64>().ok(), b.trim().parse::<u64>().ok()) {
        (Some(s), Some(e)) => (s, e.min(len.saturating_sub(1))),
        (Some(s), None) => (s, len.saturating_sub(1)),
        // "bytes=-500": the last 500 bytes
        (None, Some(n)) => (len.saturating_sub(n), len.saturating_sub(1)),
        (None, None) => {
            return Served {
                status: 200,
                content_range: None,
                body: bytes.to_vec(),
            };
        }
    };
    if len == 0 || start > end || start >= len {
        return Served {
            status: 416,
            content_range: Some(format!("bytes */{len}")),
            body: Vec::new(),
        };
    }
    Served {
        status: 206,
        content_range: Some(format!("bytes {start}-{end}/{len}")),
        body: bytes[start as usize..=end as usize].to_vec(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
