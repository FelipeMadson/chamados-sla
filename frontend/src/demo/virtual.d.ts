// Módulos virtuais resolvidos em vite.config.ts: reais com VITE_DEMO=true, stubs vazios no build normal.
declare module 'virtual:demo/server' {
  export const demoRequest: typeof import('./server').demoRequest
}
declare module 'virtual:demo/credentials' {
  export const DEMO_PASSWORD: string
}
declare module 'virtual:demo/banner' {
  const DemoBanner: typeof import('./DemoBanner').default
  export default DemoBanner
}
