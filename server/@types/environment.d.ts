declare global {
  namespace NodeJS {
    interface ProcessEnv {
      NODE_ENV: string
      PORT?: string
      APPLICATIONINSIGHTS_CONNECTION_STRING: string
      NO_HTTPS?: string
    }
  }
}

export {}
