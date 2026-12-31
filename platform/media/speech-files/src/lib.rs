//! The models dictation runs: which files each is, and where they are kept.
//! `domicile-speech-models` downloads them, and `domicile-transcribe` and
//! `domicile-tidy-speech`, which use no network, read them.

use std::path::{Path, PathBuf};

use domicile_xdg::base_dirs::{home, BaseDir};

/// A model, as files at one commit of a Hugging Face repository.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Model {
    /// Its directory's name.
    pub name: &'static str,
    /// The largest first.
    pub files: &'static [ModelFile],
}

/// One file of a model.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ModelFile {
    pub name: &'static str,
    pub bytes: u64,
    /// Its SHA-256, in hexadecimal.
    pub sha256: &'static str,
}

/// Turns speech into text: NVIDIA's Parakeet TDT 0.6B v2, quantized to 8 bits.
/// English. CC BY 4.0.
pub const PARAKEET: Model = Model {
    name: "parakeet-tdt-0.6b-v2-int8",
    files: &[ENCODER, DECODER, JOINER, TOKENS],
};

/// Tidies text: S1-mini by Superwhisper, quantized to 4 bits. Apache 2.0, and
/// its license asks that it is called by that name.
pub const S1_MINI: Model = Model {
    name: "s1-mini-q4-k-m",
    files: &[S1_MINI_WEIGHTS],
};

/// Parakeet's: turns the spectrogram into frames.
pub const ENCODER: ModelFile = ModelFile {
    name: "encoder.int8.onnx",
    bytes: 652_282_309,
    sha256: "92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b",
};

/// The prediction network, which follows the tokens so far.
pub const DECODER: ModelFile = ModelFile {
    name: "decoder.int8.onnx",
    bytes: 7_257_753,
    sha256: "4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41",
};

/// Scores tokens from a frame and the prediction.
pub const JOINER: ModelFile = ModelFile {
    name: "joiner.int8.onnx",
    bytes: 1_739_080,
    sha256: "77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428",
};

/// The vocabulary.
pub const TOKENS: ModelFile = ModelFile {
    name: "tokens.txt",
    bytes: 9_384,
    sha256: "ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d",
};

/// S1-mini's only file: its weights and its vocabulary.
pub const S1_MINI_WEIGHTS: ModelFile = ModelFile {
    name: "s1-mini-q4_k_m.gguf",
    bytes: 484_219_808,
    sha256: "3b41ebe2502cbd03e811d5d16b022f5ab551eda58d62597d152f89535003c634",
};

impl Model {
    /// Where it is kept: under `$XDG_STATE_HOME/domicile/speech`. `None` when
    /// the environment names no home.
    pub fn directory(&self, env: &dyn Fn(&str) -> Option<String>) -> Option<PathBuf> {
        let state = home(BaseDir::State, env)?;
        Some(state.join("domicile/speech").join(self.name))
    }

    /// Whether every file is in `directory`. A file takes its name only once
    /// its download is checked, so its presence is enough.
    pub fn installed(&self, directory: &Path) -> bool {
        self.files
            .iter()
            .all(|file| directory.join(file.name).exists())
    }

    /// How big its files are together.
    pub fn bytes(&self) -> u64 {
        self.files.iter().map(|file| file.bytes).sum()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_model_is_kept_with_the_desktops_state() {
        let env = |name: &str| (name == "HOME").then(|| "/home/u".to_string());
        assert_eq!(
            PARAKEET.directory(&env),
            Some(PathBuf::from(
                "/home/u/.local/state/domicile/speech/parakeet-tdt-0.6b-v2-int8"
            ))
        );
        assert_eq!(PARAKEET.directory(&|_| None), None);
    }

    #[test]
    fn a_model_missing_a_file_is_not_installed() {
        let kept = tempfile::tempdir().expect("a directory");
        for (n, file) in PARAKEET.files.iter().enumerate() {
            assert!(!PARAKEET.installed(kept.path()), "with {n} files");
            std::fs::write(kept.path().join(file.name), "").expect("the file is written");
        }
        assert!(PARAKEET.installed(kept.path()));
    }

    #[test]
    fn a_model_is_as_big_as_its_files() {
        assert_eq!(PARAKEET.bytes(), 661_288_526);
    }
}
