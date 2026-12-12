// The stock PlayCanvas 2.24 Basis worker generates JS functions from strings
// during startup. The game permits WebAssembly, but blocks string execution.
// Keep both vendor files intact and substitute closures for just the generated
// Emscripten bindings. This lets the worker read the original KTX2 in each GLB.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function staticBasisGlue() {
    const original = readFileSync(new URL('../../public/vendor/basis/basis.wasm.js', import.meta.url), 'utf8');
    if (createHash('sha256').update(original).digest('hex') !== '82143c2193310331a3186530cc1615950f5ddd4d308aa6a25d82ad1d5933c624') {
        throw new Error('Basis glue changed. Check whether the new worker still needs static bindings.');
    }
    // Reuse the generated type converters, overload checks and destructor rules.
    return original
        .replace(/function newFunc\(.*?(?=var __embind_register_class_constructor=)/s, `
function craftInvokerFunction(name, types, classType, invoke, target) {
    const method = types[1] !== null && classType !== null;
    const start = method ? 1 : 2;
    const stack = types.slice(1).some(type => type && type.destructorFunction === undefined);
    return createNamedFunction(name, function (...args) {
        if (args.length !== types.length - 2) throwBindingError(name + ': wrong argument count');
        const destructors = stack ? [] : null;
        const wire = [];
        for (let i = start; i < types.length; i++) {
            wire.push(types[i].toWireType(destructors, i === 1 ? this : args[i - 2]));
        }
        const result = invoke(target, ...wire);
        if (stack) runDestructors(destructors);
        else for (let i = start; i < types.length; i++) types[i].destructorFunction?.(wire[i - start]);
        if (types[0].name !== 'void') return types[0].fromWireType(result);
    });
}
`)
        .replace(/var emval_get_global=.*?(?=var __emval_get_global=)/s, 'var emval_get_global=()=>globalThis;')
        .replace(/var params=\["retType"\].*?(?=returnId=emval_addMethodCaller)/s, `
const parameters = types.slice(1);
const invokerFunction = (handle, name, destructors, ptr) => {
    const args = parameters.map(type => {
        const value = type.readValueFromPointer(ptr);
        ptr += type.argPackAdvance;
        return value;
    });
    const result = handle[name](...args);
    parameters.forEach((type, i) => type.deleteObject?.(args[i]));
    if (!retType.isVoid) return retType.toWireType(destructors, result);
};
`)
        .replace(/var craftEmvalAllocator=.*?(?=var emval_newers=)/s, `
const craftEmvalAllocator = count => (constructor, argTypes, ptr) => {
    const args = emval_lookupTypes(count, argTypes).map(type => {
        const value = type.readValueFromPointer(ptr);
        ptr += type.argPackAdvance;
        return value;
    });
    return Emval.toHandle(new constructor(...args));
};
`);
}

export function basisWorker() {
    const fileName = 'vendor/basis/basis-static.js';
    const source = staticBasisGlue();
    return {
        name: 'static-basis-worker',
        configureServer(server) {
            server.middlewares.use('/' + fileName, (_req, res) => {
                res.setHeader('Content-Type', 'application/javascript');
                res.end(source);
            });
        },
        generateBundle() {
            this.emitFile({ type: 'asset', fileName, source });
        },
    };
}
