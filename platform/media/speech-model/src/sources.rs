//! Where each model comes from. Every address names one commit, so what a
//! version of Domicile downloads never changes.

use domicile_speech::model_files::{self as speech, ModelFile};
use domicile_voice::model_files as voice;

/// A model that can be downloaded.
#[derive(Debug, Clone, Copy)]
pub struct Model {
    /// Its directory's name.
    pub name: &'static str,
    /// Every file of it.
    pub files: &'static [ModelFile],
    pub sources: &'static [Source],
}

/// Files of a model at one address.
#[derive(Debug, Clone, Copy)]
pub struct Source {
    /// The address. Each file is at its name under it.
    pub from: &'static str,
    pub files: &'static [ModelFile],
}

/// What `domicile-speech` runs, as sherpa-onnx converted it.
pub const SPEECH: Model = Model {
    name: speech::MODEL,
    files: &speech::FILES,
    sources: &[Source {
        from: "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/resolve/84b478d541cdbf0c296a7ab5f1e20a6f8f998114",
        files: &speech::FILES,
    }],
};

/// What `domicile-voice` runs: the networks as KevinAHM converted them, and
/// Kyutai's own vocabulary and voice.
pub const VOICE: Model = Model {
    name: voice::MODEL,
    files: &voice::FILES,
    sources: &[
        Source {
            from: "https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04",
            files: &[voice::FOLLOWER, voice::DECODER, voice::TEXT, voice::FLOW, voice::BUNDLE],
        },
        Source {
            from: "https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_2026-04",
            files: &[voice::TOKENS],
        },
        Source {
            from: "https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_2026-04/embeddings",
            files: &[voice::VOICE],
        },
    ],
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_file_of_a_model_comes_from_somewhere() {
        for model in [SPEECH, VOICE] {
            let mut sourced: Vec<_> = model
                .sources
                .iter()
                .flat_map(|source| source.files)
                .map(|file| file.name)
                .collect();
            let mut files: Vec<_> = model.files.iter().map(|file| file.name).collect();
            sourced.sort_unstable();
            files.sort_unstable();
            assert_eq!(sourced, files, "{}", model.name);
        }
    }
}
