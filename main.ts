// Thin doorway for the runtime: the kit launches this file, and all the
// real counting work lives next door in the plain JavaScript module.
// Handing control over is the whole job here, nothing more.
await import("./main.mjs");
