These facts about Companion are confirmed. Use them, and don't list them as assumptions.

- Companion runs each upgrade script once per connection and remembers how many it has run. Editing a released script never reaches connections that already ran it.
- When a connection is disabled or deleted, Companion calls `destroy()` and then stops the module's process. `destroy()` must still clean up.
- Companion replaces variables (text options with `useVariables`, and options in expression mode) before an action or feedback callback runs. The callback only sees the result.
- **API 2 modules:** every action and feedback option is stored as `{ isExpression, value }`, also options saved by an API 1 version of the module. Upgrade scripts always receive that shape, and what they return is stored without changes. A bare value is read as `undefined`, and Companion then refuses to run the action ("Failed to parse action options").
- **API 1 modules:** Companion 5 passes bare option values to upgrade scripts and wraps the result itself.
- An installed module runs from its built package, with the bundled `main.js` at the top. Files it reads while running must be part of that package.
- A module can call `setActionDefinitions()` at any time. But Companion runs the `subscribe` callbacks of saved actions only once, right after `init()`. A module that defines its actions later must call `this.subscribeActions()` itself.
- Companion catches and logs errors thrown by action callbacks.
