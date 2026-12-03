//! Renders the SVG the UI draws into PNG, JPEG and (multi-page) PDF, and
//! writes Markdown from the document model.
//!
//! The UI produces the SVG with the same code that draws the screen, so the
//! export matches the display. Text needs the same fonts on both sides: the
//! bundled families are embedded here; system fonts are only a fallback for
//! characters they lack.

pub mod foreign;
pub mod interchange;
mod markdown;
pub mod pptx;

use std::sync::Arc;

use resvg::usvg::{self, ImageHrefResolver, ImageKind, fontdb};

pub use markdown::{ExportContent, MarkdownOptions, markdown};

#[derive(Debug, thiserror::Error)]
pub enum ExportError {
    #[error("invalid drawing: {0}")]
    Svg(#[from] usvg::Error),
    #[error("image too large or empty")]
    Size,
    #[error("encoding failed: {0}")]
    Encode(String),
}

/// Raster formats.
#[derive(Debug, Clone, Copy)]
pub enum Raster {
    /// Transparent background if the drawing has none.
    Png,
    /// JPEG has no transparency: drawn on white.
    Jpeg { quality: u8 },
}

/// Looks up the bytes of a document asset by name (`asset:<name>` in an image href).
pub type Assets<'a> = &'a (dyn Fn(&str) -> Option<Vec<u8>> + Sync);

const FONTS: [&[u8]; 7] = [
    include_bytes!("../fonts/Inter.ttf"),
    include_bytes!("../fonts/Inter-Italic.ttf"),
    include_bytes!("../fonts/SourceSerif4.ttf"),
    include_bytes!("../fonts/SourceSerif4-Italic.ttf"),
    include_bytes!("../fonts/JetBrainsMono.ttf"),
    include_bytes!("../fonts/JetBrainsMono-Italic.ttf"),
    include_bytes!("../fonts/Caveat.ttf"),
];

/// Largest raster edge in pixels; beyond this memory use gets silly.
pub const MAX_PIXELS: u32 = 16_384;

pub struct Renderer {
    fontdb: Arc<fontdb::Database>,
}

impl Default for Renderer {
    fn default() -> Self {
        Self::new()
    }
}

impl Renderer {
    pub fn new() -> Self {
        let mut db = fontdb::Database::new();
        for f in FONTS {
            db.load_font_data(f.to_vec());
        }
        // The UI's font stacks start with the web font names ("Inter Variable").
        db.set_sans_serif_family("Inter");
        db.set_serif_family("Source Serif 4");
        db.set_monospace_family("JetBrains Mono");
        db.set_cursive_family("Caveat");
        db.load_system_fonts();
        Self {
            fontdb: Arc::new(db),
        }
    }

    fn tree(&self, svg: &str, assets: Assets) -> Result<usvg::Tree, ExportError> {
        let opt = usvg::Options {
            fontdb: self.fontdb.clone(),
            font_family: "Inter".into(),
            image_href_resolver: ImageHrefResolver {
                resolve_data: ImageHrefResolver::default_data_resolver(),
                resolve_string: Box::new(move |href: &str, opts: &usvg::Options| {
                    let name = href.strip_prefix("asset:")?;
                    image_kind(assets(name)?, opts)
                }),
            },
            ..usvg::Options::default()
        };
        Ok(usvg::Tree::from_str(svg, &opt)?)
    }

    /// One image of the drawing, `scale` pixels per SVG unit.
    pub fn raster(
        &self,
        svg: &str,
        assets: Assets,
        scale: f32,
        format: Raster,
    ) -> Result<Vec<u8>, ExportError> {
        let tree = self.tree(svg, assets)?;
        let w = (tree.size().width() * scale).ceil();
        let h = (tree.size().height() * scale).ceil();
        if !(1.0..=MAX_PIXELS as f32).contains(&w) || !(1.0..=MAX_PIXELS as f32).contains(&h) {
            return Err(ExportError::Size);
        }
        let mut pixmap =
            resvg::tiny_skia::Pixmap::new(w as u32, h as u32).ok_or(ExportError::Size)?;
        if let Raster::Jpeg { .. } = format {
            pixmap.fill(resvg::tiny_skia::Color::WHITE);
        }
        resvg::render(
            &tree,
            resvg::tiny_skia::Transform::from_scale(scale, scale),
            &mut pixmap.as_mut(),
        );
        match format {
            Raster::Png => pixmap
                .encode_png()
                .map_err(|e| ExportError::Encode(e.to_string())),
            Raster::Jpeg { quality } => {
                // Opaque after filling white, so dropping alpha is lossless.
                let rgb: Vec<u8> = pixmap
                    .data()
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .flat_map(|p| [p[0], p[1], p[2]])
                    .collect();
                let mut out = Vec::new();
                image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality.clamp(1, 100))
                    .encode(
                        &rgb,
                        pixmap.width(),
                        pixmap.height(),
                        image::ExtendedColorType::Rgb8,
                    )
                    .map_err(|e| ExportError::Encode(e.to_string()))?;
                Ok(out)
            }
        }
    }

    /// A PDF with one page per SVG; each page takes the SVG's size in points
    /// (the UI sizes the pages for the chosen paper). Text stays selectable.
    pub fn pdf(&self, pages: &[String], assets: Assets) -> Result<Vec<u8>, ExportError> {
        use krilla_svg::{SurfaceExt, SvgSettings};
        let mut doc = krilla::Document::new();
        for svg in pages {
            let tree = self.tree(svg, assets)?;
            let size = tree.size();
            let settings = krilla::page::PageSettings::from_wh(size.width(), size.height())
                .ok_or(ExportError::Size)?;
            let mut page = doc.start_page_with(settings);
            let mut surface = page.surface();
            surface.draw_svg(
                &tree,
                krilla::geom::Size::from_wh(size.width(), size.height())
                    .ok_or(ExportError::Size)?,
                SvgSettings::default(),
            );
            surface.finish();
            page.finish();
        }
        doc.finish()
            .map_err(|e| ExportError::Encode(format!("{e:?}")))
    }
}

fn image_kind(bytes: Vec<u8>, opts: &usvg::Options) -> Option<ImageKind> {
    let b = &bytes;
    if b.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some(ImageKind::PNG(Arc::new(bytes)))
    } else if b.starts_with(&[0xFF, 0xD8]) {
        Some(ImageKind::JPEG(Arc::new(bytes)))
    } else if b.starts_with(b"GIF8") {
        Some(ImageKind::GIF(Arc::new(bytes)))
    } else if b.len() > 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        Some(ImageKind::WEBP(Arc::new(bytes)))
    } else {
        usvg::Tree::from_data_nested(b, opts)
            .ok()
            .map(ImageKind::SVG)
    }
}
