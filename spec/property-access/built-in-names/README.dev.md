## Development notes

**Status:** implemented

### Links

- Split out of the [property access](../README.md) page, whose text this page continues.
- The prototype names, and which member functions are prohibited and which allowed, are held by [`fjs/js/prototype`](../../../fjs/js/prototype/module.f.js); [its README](../../../fjs/js/prototype/README.md) has one row per prohibited member function, with the reason.
- The reason for refusing a prototype name is recorded in [property-accessor](../../todo/2330-property-accessor.md).

### What Is Refused

Each of these is valid JavaScript, refused here by design.

**As a read.** A prototype name is a compilation error as the key of an access,
in either spelling, with `prohibited property name`:

```js
o.toString
o["toString"]
```

JavaScript would find a function there and this language nothing, and a module
must mean one thing in both. The rule refuses reading such a name, not owning
it. The same names are refused as the key of `"k" in o`, the presence check
([`in`](../../operators/in/README.md)). The read stays refused where the call is
allowed, since a detached built-in is a function that only fails.

**As a call.** `a.push(1)`, `a.valueOf()` and the other member functions the
compiler lists as prohibited calls are compilation errors,
`prohibited member function`, each with its own reason. Every other prototype
name but `length` is an allowed call.
