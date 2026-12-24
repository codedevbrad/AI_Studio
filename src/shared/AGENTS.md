# Shared contracts

Keep this layer platform independent. Define serializable DTOs and pure rules here. Keep secrets, database handles, DOM, Electron and UI imports outside it. Express missing measurements explicitly. TypeScript annotations do not validate untrusted input at runtime. Add tests for shared rules and coordinate changes with both ends of the bridge.
