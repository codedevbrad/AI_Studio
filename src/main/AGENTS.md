# Main process

Own native resources and authorization here. Keep `index.ts` focused on composition and window lifecycle.

- Bind IPC to the intended web contents. Check the sending frame and expected document, then validate payloads before doing work. Test both success and rejection.
- Prefer narrow, project-scoped operations. Resolve identifiers in main. For future imports, check canonical path containment including junctions, file type and size.
- Close resources on every exit path. Release watchers and cancel obsolete work on project switches. Keep bulk processing off the Electron event loop.
- Unit-test policy and services without an Electron window. Rebuild and smoke-test the bridge after changing its handlers.
