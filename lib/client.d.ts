declare global {
  interface Window {
    __ModuleLoader__: {
      load(definition: {
        id: string
        factory: (require: (id: string) => any) => void
      }): unknown
    }
  }
}

export {}
