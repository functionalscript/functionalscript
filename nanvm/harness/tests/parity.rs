//! The native host against the Node one. `fixtures/parity.mjs` holds programs
//! that do file operations inside a directory they are given and answer what
//! each returned; they are performed here by `nanvm-effects-node` and by the
//! Node runner in `fjs/nanvm/parity/proof.mjs`, and both must answer the
//! `expected` each case carries.

#[cfg(not(target_family = "wasm"))]
mod common;

#[cfg(not(target_family = "wasm"))]
mod host {
    use super::common::{member, names, perform_case};
    use nanvm_effects_node::{Native, Scratch};
    use nanvm_harness::fixtures::parity;
    use nanvm_lib::vm::{Object, ToArray, unstable::string_any};

    /// Every case answers what it expects. A WebAssembly host has no
    /// directory to give a test.
    #[test]
    fn the_native_host_answers_what_the_cases_expect() {
        let exports = nanvm_lib::vm::exports(parity::module);
        let cases = names(&exports);
        assert!(!cases.is_empty());
        for case in cases {
            // The thunks fixture catches language throws inside both host operations.
            if cfg!(panic = "abort") && case == "thunks" {
                continue;
            }
            let object = Object::try_from(member(&exports, &case)).unwrap();
            let directory = Scratch::new(&case);
            let root = string_any(&directory.path().to_string_lossy());
            let mut host = Native::buffered(&[]);
            perform_case(&case, &object, [root].to_array(), &mut host);
        }
    }
}
