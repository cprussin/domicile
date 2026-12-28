//! The voice model's files: which they are.

use domicile_speech::model_files::ModelFile;

/// The model, as its directory is named: Kyutai's Pocket TTS, quantized to 8
/// bits, with the voice of Alba MacKenna. English. Both CC BY 4.0.
pub const MODEL: &str = "pocket-tts-english-2026-04-int8";

/// Follows the text and the sound so far, to where the next moment goes.
pub const FOLLOWER: ModelFile = ModelFile {
    name: "flow_lm_main_int8.onnx",
    bytes: 76_341_079,
    sha256: "f9bd8106b79a0192c1c43399ab938fb24900a95c1c599870d75a884e99000116",
};

/// Turns noise into the next moment of sound, still encoded.
pub const FLOW: ModelFile = ModelFile {
    name: "flow_lm_flow_int8.onnx",
    bytes: 9_962_530,
    sha256: "3dd781ee5abee9e195320bf0106bebd6372a852b3b36352524ee78b40554635d",
};

/// Decodes moments into samples.
pub const DECODER: ModelFile = ModelFile {
    name: "mimi_decoder_int8.onnx",
    bytes: 22_684_077,
    sha256: "3630450a3297a101792a6ac66619ebc70ab916b265e6220c2afaef8b1673f925",
};

/// What each token of the text is to the model.
pub const TEXT: ModelFile = ModelFile {
    name: "text_conditioner.onnx",
    bytes: 16_388_344,
    sha256: "4ecee995fb69f85c7a7493d11f7b5ee15d9950facc7ab3f5c9c49ef1e03847bb",
};

/// The states the networks carry from one run to the next.
pub const BUNDLE: ModelFile = ModelFile {
    name: "bundle.json",
    bytes: 24_381,
    sha256: "bab643150f437f37df080a710520ff39ed9ebd9a339f8ebdc739f7eddfc28b3f",
};

/// The vocabulary.
pub const TOKENS: ModelFile = ModelFile {
    name: "tokenizer.json",
    bytes: 245_020,
    sha256: "f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687",
};

/// The voice: the model's state after it heard the speaker.
pub const VOICE: ModelFile = ModelFile {
    name: "alba.safetensors",
    bytes: 6_244_152,
    sha256: "1b704240aa9da36ab32ac05c46a8a9172031c82bc07dbab9df834f0063b24985",
};

/// Every file of the model, the largest first.
pub const FILES: [ModelFile; 7] = [FOLLOWER, DECODER, TEXT, FLOW, VOICE, TOKENS, BUNDLE];
