mod cancel;

fn main() {
    let _cancel = match cancel::install_handler() {
        Ok(token) => token,
        Err(message) => {
            eprintln!("{message}");
            std::process::exit(1);
        }
    };
    let _ = coderlens_core::VERSION;
    eprintln!("coderlens CLI is not implemented yet.");
    std::process::exit(2);
}
