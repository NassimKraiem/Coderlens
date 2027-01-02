use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

/// Shared cancellation token used by long-running core scans.
pub type CancelToken = Arc<AtomicBool>;

/// Installs a Ctrl-C handler that sets the returned cancellation token.
pub fn install_handler() -> Result<CancelToken, String> {
    let token = Arc::new(AtomicBool::new(false));
    let handler_token = Arc::clone(&token);
    ctrlc::set_handler(move || {
        handler_token.store(true, Ordering::Relaxed);
    })
    .map_err(|err| format!("Could not install Ctrl-C handler: {err}"))?;
    Ok(token)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_cancel_token_starts_clear() {
        let token = CancelToken::default();
        assert!(!token.load(Ordering::Relaxed));
    }
}
