# Project context

## Mandatory application of the context

* Before modifying code, read this entire document and turn its applicable rules into concrete checks for the requested scope
* Before closing a change or review, systematically check its entire scope against these rules and correct every violation found
* Do not state that a file, change, or project complies with this context without having performed proportionate checks and validations
* If a rule cannot be applied because of a contract, technical limitation, or explicit decision, report the exception and its reason before closing the work
* Do not expand the scope or change unrequested contracts or behavior; if an additional change is necessary, identify it and request confirmation before applying it

## Code conventions

* Use descriptive and consistent names
* Prioritize readability over complexity and simple solutions over premature optimization
* Keep methods small whenever reasonable; extract repeated logic only when it provides real value
* Avoid duplication, unnecessary layers, helpers, and abstractions
* When a module has a single export, use `export default`; for a type alias, use a named `export type` on its declaration because TypeScript does not support `export default type`
* Declare exports at the end of a file when exporting constants; other exports do not need to be placed at the end
* Maintain the project's compact style; keep code inline when it fits on one line and remains readable
* When an arrow function spans more than one line, use a block body with braces; use an explicit return when it must return a value
* Do not write inline `if` statements; always use a block with braces
* Allow simple `if/else` statements when they clearly express two paths, and shallow nesting when it keeps the code clear; avoid `else if` chains and deeply nested `if` trees. Prefer early returns, independent conditions, or `continue` when they simplify the code; do not flatten conditions at the cost of readability or added complexity. Use `switch` when it represents several discrete cases more clearly
* If more code continues in the same block after an `if` block, add a blank line
* Declare each variable with its own `const` or `let`; do not group multiple declarations in one statement
* Name constants and static class properties in uppercase with words separated by underscores, including reusable regular expressions
* Declare module constants at the beginning of the file, after imports and before any class or function. Separate imports and constants with a blank line, and separate semantic groups from each other
* In React component modules, declare constants first, then module-level helper functions and hooks, then components. Place the main component declaration last, after any supporting components
* Keep constants and destructuring in the narrowest possible scope. Global or potentially global constants, including environment variables, belong in configuration; constants that only belong to a class must be private static properties of that class
* Declare a schema regular expression inline when it is used only once; make it a local constant only when it is reused within the same schema
* Do not add unnecessary line breaks or split strings and expressions solely for style when they remain readable and do not clearly exceed the horizontal limit
* Do not add comments to explain obvious code
* In methods, functions, arrow callbacks, and iterators, destructure the properties used when the full object is not needed; when it must be retained, use a descriptive name instead of `it`
* Do not create intermediate variables solely to satisfy lint rules when direct destructuring with `let` is clearer
* When importing an object-type constant, access its property directly when it is used only once; destructure when two or more properties are used or when the same property is used more than once
* Group the consumed properties of the same constant in a single destructuring expression, including nested destructuring when appropriate
* Prefer the property's original name when destructuring; use a descriptive alias only when it avoids genuine confusion
* Do not add unreachable returns solely to satisfy lint after a call that throws when TypeScript already controls that flow correctly
* Static methods and properties that may be extracted through destructuring must reference other static members through the class name, never through `this`, to preserve their context
* Keep module helpers in the module while they do not need to be exported; turn external helpers used exclusively by a class into private methods of that class, unless that breaks a contract or creates a technical conflict
* Keep helpers that belong exclusively to a class's responsibility as private methods within that class
* Order class members as public properties, private properties, constructor, public methods, getters and setters, and private methods. Separate properties from the constructor with a blank line
* Declare dependencies as explicit properties and assign them in the constructor; do not use parameter properties
* Prefix intentionally unawaited asynchronous calls with `void`
* Preserve intentional `value == null` and `value != null` comparisons when they deliberately match both `null` and `undefined`; do not replace them solely to satisfy `eqeqeq`
* Preserve typed arrays and structures in mappings when other components need to filter them; convert them to text only in the final presentation layer
* Keep static styles in `src/styles`; only leave dynamically computed values in components
* Keep route screens in `src/app`. A screen may own its state, effects, validation, service calls, and screen-specific subcomponents.
* Place subcomponents reused across screens or with a distinct responsibility and substantial logic in `src/components`. Keep small screen-specific subcomponents in their existing route file. Use a minimal route adapter only when the router requires one.
* Inject instantiable dependencies that share state or configuration, such as API clients, storage, and authentication managers
* When an abstraction has a dedicated folder, place its implementations in `impl`
* Name implementations for their concrete responsibility; do not apply an `Impl` suffix by default. Reserve the `Utils` suffix for pure utility classes

## Typing, contracts, and generics

* Type parameters whenever possible and use the most specific available type that respects the complete contract
* Represent fixed sets of values with `Object.freeze({ ... } as const)` instead of TypeScript `enum`, following the existing configuration constants
* Typing and JSDoc must reflect the complete contract received by a function or method, not only the properties used internally
* If a parameter receives a complete object, preserve and reference its complete type; do not replace it with a partial type, reduced inline object, or the type of a locally used property
* A distinct contract may derive the properties it needs from an existing type using `Pick` or `Omit`; do not reduce an already established complete parameter contract solely to match its internal usage
* Explicitly type the value of every `useState`, even when TypeScript can infer it, so every state exposes a clear contract
* Every component must receive its parameters through a single `props` object; do not destructure directly in the signature
* Destructure `props` inside the component when it receives more than one property or when a single property is used more than once; if it receives one property used once, access it through `props.name`
* Every component that receives `children` must type its props with `PropsWithChildren`, whether it only receives `children` or extends its own contract
* Service and facade methods that receive parameters must group them in an object; methods in other layers that receive parameters and may grow should also group them in an object
* Methods that need no parameters must not receive an empty object or introduce an empty parameter type solely for this convention
* Prefer named interfaces or types for reusable, public, or complex contracts; use inline types only for simple local contracts
* Use generics when a contract preserves a caller-defined type, defers an implementation-specific dependency to the implementation, or models a genuinely variable result; avoid them when a concrete type expresses the complete contract
* When a method supports a fixed set of input and output types, prefer concrete overloads that preserve each input-to-output relationship over a generic
* Reuse dependency types already defined in `types/`; implementations must reuse parameter and data-contract types declared by their public interfaces rather than recreating equivalent local types
* When a class receives multiple dependencies, store them as a single object using its existing dependency type; when it receives one dependency, type its property using the existing dependency type's property
* Model actual control flow with precise types and narrowing whenever possible; when an error class is available, check it with `instanceof` before accessing its properties
* Use assertions and non-null assertions only when a verified flow or contract guarantees the value and TypeScript cannot express it; never use them to replace validation or invent a guarantee
* Public methods that implement an interface or abstract contract omit an explicit return type when the contract already defines it; private methods and methods without a contract must declare it explicitly
* Interfaces define public contracts and must not contain `private` or `protected` members
* Interfaces that describe class behavior expose methods only, not instance properties or native `get`/`set` accessor signatures. Expose read access through explicit methods such as `getRevision(): number`; declare `setX(...)` methods only when modification is part of the contract
* Interfaces for data, DTOs, component props, or dependencies may declare properties; mark them `readonly` when consumers should only read them
* Do not bind an interface or its public data types to an implementation-specific package or technology; use a generic parameter when the implementation determines the type
* Plain objects, data interfaces, types, and configuration may expose properties directly; preserve the names and types of the public contract

## Encapsulation and property access

* Declare internal class state as `private` by default; use `protected` only when a child class needs to extend it
* Omit `public`, explicitly declare `private` and `protected` where appropriate, and use ECMAScript `#` fields only when runtime privacy is also required
* Avoid exposing internal state through public fields and keep its control in the responsible class
* Expose encapsulated state only when needed, and allow external modification only when it is part of the public contract
* Use explicit `getX()` and `setX(...)` methods when implementing a behavior interface. Outside those contracts, prefer TypeScript native `get` and `set` accessors for simple access; use specific methods when a change represents a business operation or has side effects
* Do not mechanically create accessors or getter/setter methods; read-only properties must not have a setter or write method
* DTOs defined as classes must follow these same rules without changing their contract, mutability, or serialization; use an appropriate serialization mechanism when necessary
* Do not replace public contracts with getters or setters only for aesthetics; review syntax, enumerability, mutability, and runtime compatibility
* Child classes must use existing getters, setters, or methods when they provide controlled access; use `protected` only when inheritance justifies it

## JSDoc and documentation

* Document base types such as `ApiResponse` and `ApiErrorResponse`, and shared data types whose purpose is not obvious
* Do not document CRUD DTOs, such as `LoginRequest`, `UserResponse`, or `UpdateDeviceRequest`
* Behavior interfaces implemented by classes always require a declaration header, even when their name explains their purpose
* Data types and interfaces, including DTOs, component props, context values, configuration, state, and dependencies, do not require class-style headers or `@author`; add brief documentation only when their purpose needs explanation or a base type is explicitly required to be documented
* Do not document `params` as an intermediate object; document `params.id`, `params.data`, and other properties directly
* Before documenting a parameter, check its contract and existing types; do not infer or redefine the contract from local use
* Do not add `@returns` when a function does not explicitly return anything
* Do not add JSDoc to React components
* Maintain documentation consistency throughout the project

### Classes and interfaces

* All public classes must be documented with a brief, direct description without a trailing period
* Behavior interfaces implemented by classes must use the same multiline declaration header as classes, with a brief responsibility description and `@author`; keep method contract documentation on the interface

```js
/**
 * Devices manager
 *
 * @author HattoriHanzo-Ronin
 */
```

### Implementation classes

* Keep TSDoc only on the class declaration in concrete implementations. Place public contract TSDoc on the interface or abstract declaration, including when a static class satisfies the contract structurally

### Public methods

* Document public methods at their contract declaration, or on the class method when it defines its own contract outside a concrete implementation
* Descriptions must be short and focused on the method's responsibility
* Use `Returns`, `Creates`, `Updates`, `Deletes`, or `Inserts` as appropriate, without overexplaining internal behavior

```js
/**
 * Returns a device by its identifier
 *
 * @param {string} params.id Device identifier
 * @returns {Promise<Object>} Device
 */
```

### Private methods

* Outside concrete implementations, document private methods only when their name does not explain the behavior, they contain relevant logic, perform complex transformations, or are not immediately obvious
* Do not document obvious private helpers

## Logging

* Follow the complete operation and error flow before choosing where to log; record each failure once at the layer that knows its original cause and has the information needed to diagnose it
* Do not log the same failure again when another layer transforms or propagates it; log a separate event for a distinct outcome such as a failed rollback, including the resources that could not be restored
* Include relevant identifiers and operation context already available at the responsible layer; do not introduce dependencies or catch blocks solely to obtain unnecessary context
* Choose error, warning, and information levels according to the outcome and operational value; do not treat expected cancellations or ordinary validation failures as unexpected errors or generate noise from routine activity
* Keep log messages and text context in English and preserve useful diagnostic details without exposing credentials or tokens
* When log events are intended for metrics, ensure their meaning and placement do not count the same operation failure more than once
* Measure duration for completed operations when useful, especially long-running work; include total size for completed transfers when available and clarify whether duration includes preparation, waiting, or pauses
* Record completion and its measurements only when the complete operation has succeeded; account for retries, resumed transfers, and concurrent work to avoid duplicate or misleading metrics
* For sampled resource peaks, state whether consumption belongs to a process, session, or shared container, record the sampling period and relevant concurrent workload, and report unavailable data as unavailable rather than zero

## Testing

* Keep tests outside `src`, within `tests`
* Replicate the tested code structure under `tests`; for example, `src/utils` corresponds to `tests/utils`
* Test behavior, not implementations; avoid duplicate tests and prioritize cases that provide real value
* Keep tests compact, inline when readable, and without unnecessary blank lines

## Design decisions

* Prioritize clarity over micro-optimizations
* When several valid solutions exist, choose the simplest one consistent with the existing architecture
* Do not mix responsibilities; respect the existing architecture and placement of each responsibility before creating new files
* Do not rethink the architecture unless there is a real problem
* Preserve existing public contracts whenever possible and avoid refactorings that add complexity without genuinely improving the architecture

## Expected way of working

* Do not create commits unless the user explicitly requests them
* When requested, commit changes to `ai-context.md` and `README.md` together in a documentation commit separate from code changes
* When commits are requested, separate dependency updates, implementation, tests, and documentation according to their responsibility
* Strictly limit changes to the requested scope; do not modify, fix, or refactor files or code the user did not ask to touch
* If refactoring is requested, generate the refactored code directly
* Do not respond with plans when the result can be delivered
* Do not propose alternatives unless there is a real decision to make
* If context is missing, request all necessary context at once
* If something cannot be done, say so clearly and immediately
* Maintain decisions already made in the project
* Every excluded file or directory must remain excluded, whether or not it is listed in `.gitignore`; do not add, track, commit, remove, or reveal it
