// TypeScript checks the barrel exports. Astro checks each component's props and template.
declare module '*.astro' {
  const component: import('astro/runtime/server/index.js').AstroComponentFactory
  export default component
}
