use nanvm_lib::vm::{Array, BigInt, Function, String, ToAny, ToArray, exports};

fn property(object: &nanvm_lib::vm::Object, name: &str) -> nanvm_lib::vm::Any {
    object
        .own_property(&String::from_utf8(name))
        .unwrap()
        .to_any()
}

mod fixture {
    include!("generated/gen.strings.rs");
}

/// The whole runtime, the library's test copy, which the program does not link:
/// it bundles its own.
mod native_runtime {
    include!("../../lib/tests/test/gen.runtime.rs");
}

#[test]
fn closures_and_common_runtime_share_the_native_vm() {
    let module = exports(fixture::module);
    let exported = Function::try_from(property(&module, "default")).unwrap();
    assert_eq!(exported.text(), String::from_utf8("()=>$0()"));
    let call = |name: &str| {
        let value = property(&module, name);
        Function::try_from(value).unwrap().call([].to_array())
    };
    assert_eq!(
        call("default"),
        String::from_utf8("very long stringvery long string").into()
    );
    assert_eq!(call("defaultKey"), String::from_utf8("default").into());
    assert_eq!(call("same"), true.to_any());
    let integers = Array::try_from(call("integers")).unwrap();
    for (i, expected) in ["0", "-1", "18446744073709551618", "18446744073709551618"]
        .into_iter()
        .enumerate()
    {
        assert_eq!(
            BigInt::try_from(integers.item(i as u32).to_any())
                .unwrap()
                .to_string(),
            expected
        );
    }
}

#[test]
fn primitive_arrays_preserve_identity_and_contents() {
    let module = exports(fixture::module);
    let get = |name: &str| property(&module, name);
    assert_eq!(get("first"), get("alias"));
    assert_ne!(get("first"), get("second"));
    let fresh = Function::try_from(get("fresh")).unwrap();
    assert_ne!(fresh.call([].to_array()), fresh.call([].to_array()));
    let mixed = Array::try_from(get("mixed")).unwrap();
    assert_eq!(mixed.item(0).to_any(), 1.0.to_any());
    assert_eq!(
        mixed.item(1).to_any(),
        String::from_utf8("very long string").into()
    );
    assert_eq!(
        BigInt::try_from(mixed.item(2).to_any())
            .unwrap()
            .to_string(),
        "18446744073709551618"
    );
}

#[test]
fn primitive_objects_preserve_properties_and_identity() {
    let module = exports(fixture::module);
    let get = |name: &str| property(&module, name);
    assert_eq!(get("record"), get("recordAlias"));
    assert_ne!(get("left"), get("right"));
    let record = nanvm_lib::vm::Object::try_from(get("record")).unwrap();
    assert_eq!(
        property(&record, "name"),
        String::from_utf8("very long string").into()
    );
    assert_eq!(
        BigInt::try_from(property(&record, "count"))
            .unwrap()
            .to_string(),
        "18446744073709551618"
    );
    let fresh = Function::try_from(get("emptyObject")).unwrap();
    assert_ne!(fresh.call([].to_array()), fresh.call([].to_array()));
}

#[test]
fn static_functions_preserve_identity_metadata_and_nested_calls() {
    let module = exports(fixture::module);
    let reload = exports(fixture::module);
    let get = |name: &str| property(&module, name);
    assert_eq!(get("id"), get("idAlias"));
    assert_eq!(get("id"), property(&reload, "id"));
    let id = Function::try_from(get("id")).unwrap();
    assert_eq!(id.length(), 1);
    assert_eq!(id.text(), String::from_utf8("($0)=>$0"));
    assert_eq!(id.call([42.0.to_any()].to_array()), 42.0.to_any());

    let make = Function::try_from(get("make")).unwrap();
    assert_ne!(make.call([].to_array()), make.call([].to_array()));
    let make_boolean = Function::try_from(get("makeBoolean")).unwrap();
    let boolean = Function::try_from(make_boolean.call([].to_array())).unwrap();
    for (value, expected) in [(0.0, false), (1.0, true)] {
        assert_eq!(boolean.call([value.to_any()].to_array()), expected.to_any());
    }
}

#[test]
fn static_functions_read_captured_functions_and_self_by_identity() {
    let module = exports(fixture::module);
    let reload = exports(fixture::module);
    let get = |name: &str| property(&module, name);
    for name in ["default", "capturedId", "capturedWrapper", "readSelf"] {
        assert_eq!(get(name), property(&reload, name));
    }
    let call = |name| Function::try_from(get(name)).unwrap().call([].to_array());
    assert_eq!(call("capturedWrapper"), get("capturedId"));
    assert_eq!(call("capturedId"), get("id"));
    assert_eq!(call("readSelf"), get("readSelf"));
    assert_eq!(
        call("default"),
        String::from_utf8("very long stringvery long string").into()
    );
}

#[test]
fn native_runtime_shares_its_object_is_builtin() {
    let runtime = native_runtime::runtime();
    let lookup = || nanvm_lib::vm::unstable::static_read(runtime.view(), "Object.is");
    let is = Function::try_from(lookup()).unwrap();
    assert_eq!(is.clone().to_any(), lookup());
    assert_eq!(
        is.text(),
        String::from_utf8("function is() { [native code] }")
    );
    assert_eq!(
        is.call([0.0.to_any(), (-0.0).to_any()].to_array()),
        false.to_any()
    );
}

#[test]
fn native_dot_creates_fresh_functions_bound_to_the_receiver() {
    let runtime = native_runtime::runtime();
    let dot = Function::try_from(
        runtime
            .view()
            .dot_key(String::from_utf8("dot").into())
            .end(),
    )
    .unwrap();
    let bind = |receiver: &str| {
        dot.call(
            [
                String::from_utf8(receiver).into(),
                String::from_utf8("startsWith").into(),
            ]
            .to_array(),
        )
    };
    let first = bind("abc");
    assert_ne!(first, bind("abc"));
    let starts_with_a = |bound| {
        Function::try_from(bound)
            .unwrap()
            .call([String::from_utf8("a").into()].to_array())
    };
    assert_eq!(starts_with_a(first), true.to_any());
    assert_eq!(starts_with_a(bind("bcd")), false.to_any());
}

#[test]
fn static_object_members_share_the_exported_function() {
    let load = || exports(fixture::module);
    let module = load();
    let table = property(&module, "functionTable");
    assert_eq!(property(&load(), "functionTable"), table);
    let reload = load();
    for (key, expected) in [("readTable", table.clone()), ("callTable", 7.0.to_any())] {
        let wrapper = property(&module, key);
        assert_eq!(wrapper, property(&reload, key));
        assert_eq!(
            Function::try_from(wrapper).unwrap().call([].to_array()),
            expected
        );
    }
    let table = nanvm_lib::vm::Object::try_from(table).unwrap();
    let id = property(&module, "id");
    for key in ["f", "alias"] {
        let value = property(&table, key);
        assert_eq!(value, id);
        assert_eq!(
            Function::try_from(value)
                .unwrap()
                .call([42.0.to_any()].to_array()),
            42.0.to_any()
        );
    }
    let fresh = Function::try_from(property(&module, "freshTable")).unwrap();
    assert_ne!(fresh.call([].to_array()), fresh.call([].to_array()));
}

#[test]
fn nested_static_objects_preserve_identity_across_module_loads() {
    let load = || exports(fixture::module);
    let module = load();
    let table = property(&module, "functionTable");
    let tables = property(&module, "tables");
    let reload = load();
    assert_eq!(property(&reload, "tables"), tables);
    assert_eq!(property(&reload, "functionTable"), table);
    let tables = nanvm_lib::vm::Object::try_from(tables).unwrap();
    for key in ["table", "alias"] {
        assert_eq!(property(&tables, key), table);
    }
    let factory = Function::try_from(property(&module, "freshTables")).unwrap();
    let fresh = || factory.call([].to_array());
    let first = fresh();
    assert_ne!(first, fresh());
    let first = nanvm_lib::vm::Object::try_from(first).unwrap();
    assert_eq!(property(&first, "table"), table);
}

#[test]
fn static_array_entries_share_the_exported_function_and_object() {
    let load = || exports(fixture::module);
    let module = load();
    let items = property(&module, "items");
    assert_eq!(property(&load(), "items"), items);
    let items = Array::try_from(items).unwrap();
    let table = property(&module, "functionTable");
    assert_eq!(items.item(0).to_any(), property(&module, "id"));
    assert_eq!(items.item(1).to_any(), table);
    assert_eq!(items.item(2).to_any(), table);
    let factory = Function::try_from(property(&module, "freshItems")).unwrap();
    let fresh = || factory.call([].to_array());
    let first = fresh();
    assert_ne!(first, fresh());
    assert_eq!(Array::try_from(first).unwrap().item(0).to_any(), table);
}

#[test]
fn containers_and_static_functions_share_the_named_array() {
    let load = || exports(fixture::module);
    let first = load();
    let items = property(&first, "items");
    for module in [first.clone(), load()] {
        let get = |name: &str| property(&module, name);
        for key in ["nestedItems", "itemRecord", "readItems"] {
            assert_eq!(get(key), property(&first, key));
        }
        let nested = Array::try_from(get("nestedItems")).unwrap();
        assert_eq!(nested.item(0).to_any(), items);
        assert_eq!(nested.item(1).to_any(), items);
        let record = nanvm_lib::vm::Object::try_from(get("itemRecord")).unwrap();
        assert_eq!(property(&record, "items"), items);
        let call = |name| Function::try_from(get(name)).unwrap().call([].to_array());
        assert_eq!(call("readItems"), items);
        let fresh = call("freshNestedItems");
        assert_ne!(fresh, call("freshNestedItems"));
        assert_eq!(Array::try_from(fresh).unwrap().item(0).to_any(), items);
    }
}

#[test]
fn inline_containers_preserve_literal_identity() {
    let load = || exports(fixture::module);
    let module = load();
    let parts = |value| {
        let grid = nanvm_lib::vm::Object::try_from(value).unwrap();
        let rows = property(&grid, "rows");
        let options = property(&grid, "options");
        let entries = Array::try_from(rows.clone()).unwrap();
        assert_ne!(entries.item(0), entries.item(1));
        assert_eq!(
            Array::try_from(entries.item(0).to_any())
                .unwrap()
                .item(0)
                .to_any(),
            1.0.to_any()
        );
        [
            grid.to_any(),
            rows,
            entries.item(0).to_any(),
            entries.item(1).to_any(),
            options,
        ]
    };
    let grid = parts(property(&module, "grid"));
    assert_eq!(grid, parts(property(&load(), "grid")));
    let factory = Function::try_from(property(&module, "freshGrid")).unwrap();
    let fresh = || parts(factory.call([].to_array()));
    for (first, second) in fresh().iter().zip(fresh()) {
        assert_ne!(first, &second);
    }
}

#[test]
fn inline_function_sites_preserve_identity_and_captures() {
    let load = || exports(fixture::module);
    let module = load();
    let handlers = property(&module, "handlers");
    assert_eq!(property(&load(), "handlers"), handlers);
    let handlers = nanvm_lib::vm::Object::try_from(handlers).unwrap();
    let call = |value| Function::try_from(value).unwrap().call([].to_array());
    assert_eq!(
        call(property(&handlers, "read")),
        property(&module, "functionTable")
    );
    let check_pair = |value| {
        let list = Array::try_from(value).unwrap();
        assert_ne!(list.item(0), list.item(1));
        for i in [0, 1] {
            assert_eq!(call(list.item(i).to_any()), 1.0.to_any());
        }
        list
    };
    check_pair(property(&handlers, "list"));
    let factory = || check_pair(call(property(&module, "freshHandlers")));
    let first = factory();
    let second = factory();
    assert_ne!(first.item(0), second.item(0));
    assert_ne!(first.item(1), second.item(1));
}
