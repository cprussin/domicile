//! Who runs the models: OpenAI with the user's ChatGPT plan, or a provider
//! the user has an API key for.

use serde::{Deserialize, Serialize};

use crate::model::Role;

/// A provider the user can have an API key for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Provider {
    Openai,
    Claude,
    Gemini,
    Openrouter,
}

/// What the user picked to think with.
#[derive(Debug, PartialEq, Eq)]
pub struct Picked<'a> {
    pub provider: Provider,
    /// One model of the provider's, or its usual ones.
    pub model: Option<&'a str>,
}

impl Provider {
    /// Every one, the first one the user has a key for being used when they
    /// picked none.
    pub const ALL: [Provider; 4] = [
        Provider::Openai,
        Provider::Claude,
        Provider::Gemini,
        Provider::Openrouter,
    ];

    /// What it is called.
    pub const fn name(self) -> &'static str {
        match self {
            Provider::Openai => "OpenAI",
            Provider::Claude => "Claude",
            Provider::Gemini => "Gemini",
            Provider::Openrouter => "OpenRouter",
        }
    }

    /// The model it thinks with as `role`, when the user picked none.
    ///
    /// A judge answers one word, which a small model does. OpenRouter has no
    /// small one of its own, so the one that works the desk judges too.
    pub const fn usual(self, role: Role) -> &'static str {
        match (self, role) {
            (Provider::Openai, Role::Works) => "gpt-6-sol",
            (Provider::Openai, Role::Judges) => "gpt-6-luna",
            (Provider::Claude, Role::Works) => "claude-opus-5-6",
            (Provider::Claude, Role::Judges) => "claude-haiku-5-5",
            (Provider::Gemini, Role::Works) => "gemini-pro-latest",
            (Provider::Gemini, Role::Judges) => "gemini-flash-lite-latest",
            (Provider::Openrouter, _) => "openrouter/auto",
        }
    }
}

impl Picked<'_> {
    /// What `text` picks: a provider by its key's name, such as `claude`, or
    /// a model by its id. OpenRouter's ids alone have a slash.
    pub fn read(text: &str) -> Picked<'_> {
        let whole = |provider| Picked {
            provider,
            model: None,
        };
        let one = |provider| Picked {
            provider,
            model: Some(text),
        };
        match text {
            "openai" => whole(Provider::Openai),
            "claude" => whole(Provider::Claude),
            "gemini" => whole(Provider::Gemini),
            "openrouter" => whole(Provider::Openrouter),
            id if id.contains('/') => one(Provider::Openrouter),
            id if id.starts_with("claude-") => one(Provider::Claude),
            id if id.starts_with("gemini-") => one(Provider::Gemini),
            _ => one(Provider::Openai),
        }
    }

    /// The model that thinks as `role`.
    pub fn model(&self, role: Role) -> &str {
        match (self.model, role, self.provider) {
            (Some(model), Role::Works, _) | (Some(model), _, Provider::Openrouter) => model,
            _ => self.provider.usual(role),
        }
    }
}
