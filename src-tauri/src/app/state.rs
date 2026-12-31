use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

/// Tracks the cancellation token of the currently running background task.
///
/// Starting a new task cancels the previous one, so at most one scan runs at a
/// time. Commands share this through Tauri managed state.
#[derive(Default)]
pub struct TaskState {
    cancel: Mutex<Option<Arc<AtomicBool>>>,
}

impl TaskState {
    /// Registers a fresh cancellation token, cancelling any previous task.
    pub fn begin(&self) -> Result<Arc<AtomicBool>, String> {
        let token = Arc::new(AtomicBool::new(false));
        let mut guard = self
            .cancel
            .lock()
            .map_err(|_| "Task state is unavailable".to_string())?;
        if let Some(previous) = guard.replace(Arc::clone(&token)) {
            previous.store(true, Ordering::Relaxed);
        }
        Ok(token)
    }

    /// Signals cancellation of the currently registered task, if any.
    pub fn cancel(&self) {
        if let Ok(guard) = self.cancel.lock() {
            if let Some(current) = guard.as_ref() {
                current.store(true, Ordering::Relaxed);
            }
        }
    }

    /// Clears the registered token when it is still the current one.
    pub fn finish(&self, token: &Arc<AtomicBool>) {
        if let Ok(mut guard) = self.cancel.lock() {
            let is_current = guard
                .as_ref()
                .is_some_and(|current| Arc::ptr_eq(current, token));
            if is_current {
                *guard = None;
            }
        }
    }
}

/// Separate cancellation slot for storage scans, so starting a storage scan
/// does not cancel an in-flight Git Explorer scan (and vice versa).
#[derive(Default)]
pub struct StorageTaskState {
    inner: TaskState,
}

impl StorageTaskState {
    pub fn begin(&self) -> Result<Arc<AtomicBool>, String> {
        self.inner.begin()
    }

    pub fn cancel(&self) {
        self.inner.cancel();
    }

    pub fn finish(&self, token: &Arc<AtomicBool>) {
        self.inner.finish(token);
    }
}
