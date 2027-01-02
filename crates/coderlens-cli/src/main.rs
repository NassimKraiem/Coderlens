mod args;
mod cancel;
mod output;
mod run;

use std::io::{self, Write};
use std::process::ExitCode;

use clap::Parser;

use args::Cli;
use run::RunOutcome;

fn main() -> ExitCode {
    let cli = Cli::parse();
    let cancel = match cancel::install_handler() {
        Ok(token) => token,
        Err(message) => {
            let _ = writeln!(io::stderr(), "error: {message}");
            return ExitCode::from(1);
        }
    };

    let stdout = io::stdout();
    let stderr = io::stderr();
    let mut out = stdout.lock();
    let mut err = stderr.lock();
    match run::execute(cli, &cancel, &mut out, &mut err) {
        Ok(RunOutcome::Success) => ExitCode::SUCCESS,
        Ok(RunOutcome::Cancelled) => {
            let _ = writeln!(err, "Scan cancelled.");
            ExitCode::from(130)
        }
        Ok(RunOutcome::CompletedWithFailures) => {
            let _ = writeln!(err, "One or more cleanup items failed.");
            ExitCode::from(1)
        }
        Err(error) => {
            let _ = writeln!(err, "error: {}", error.message());
            ExitCode::from(error.exit_code())
        }
    }
}
