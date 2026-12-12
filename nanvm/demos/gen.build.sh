#!/bin/sh
set -e
case "$(rustc --version)" in
"rustc 1.100.1 "*) ;;
*) echo "nanvm/demos/wasm/ is built with Rust 1.100.1, not $(rustc --version): run ./dev.sh sh ./nanvm/demos/gen.build.sh" >&2; exit 1 ;;
esac
cargo build -p nanvm-demos --release --target wasm32-unknown-unknown
cargo build -p nanvm-l0-wasm --release --target wasm32-unknown-unknown
node ./fjs/fjs-preview.mjs run ./fjs/nanvm/demos/publish/module.f.js target/wasm32-unknown-unknown/release/nanvm_demos.wasm nanvm/demos/wasm/nanvm_demos.wasm nanvm/demos/wasm hello sort collatz comma constants variables destructuring member_functions static_functions reference_map guards loops switch_statement boolean_conversion number_conversion string_conversion functions call_statements calls captures function_outputs names_and_identity parameters comments identifiers string_escapes whitespace exports operators grouping instanceof in_operator property_access entries optional_chaining values arrays bigints numbers objects strings template_literals
node ./fjs/fjs-preview.mjs run ./fjs/nanvm/demos/marked/module.f.js
node ./fjs/nanvm/demos/ir/emit.mjs
