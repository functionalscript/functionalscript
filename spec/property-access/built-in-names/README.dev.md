## Development notes

**Status:** implemented

### Links

- Split out of the [property access](../README.md) page, whose text this page continues.
- The prototype names, and which member functions are prohibited and which allowed, are held by [`fjs/js/prototype`](../../../fjs/js/prototype/module.f.js); [its README](../../../fjs/js/prototype/README.md) has one row per prohibited member function, with the reason.
- The reason for refusing a prototype name is recorded in [property-accessor](../../todo/2330-property-accessor.md).

### What Is Refused

- A prototype name as a read, in either spelling, `o.toString` or
  `o["toString"]`: [A Prototype's Name Is Refused](../dev/prototype-names/README.md).
- A member function the language does not admit, as a call, `a.hasOwnProperty(k)`:
  [A Prototype's Method Is Refused](../dev/prototype-calls/README.md).

The refused names do not grow in 1.x: a read that compiles keeps compiling
([the lists](../../../fjs/js/prototype/README.md)). Where a later ECMAScript
edition adds a name to a prototype, a module that reads that name on an array, a
string, a number or a function that does not own it gets `undefined`, where the
newer engine finds the built-in. The same holds for an optional call of the
name, `a.foo?.()`, and for `"foo" in a`: what the three answer depends on the
engine's edition, and the list of differences from JavaScript says so.

The same names are refused as the key of `"k" in o`, the presence check
([`in`](../../operators/in/README.md)). The read stays refused where the call is
admitted, since a detached built-in is a function that only fails.
