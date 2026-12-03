import session, { MemoryStore } from 'express-session'
import express, { Router } from 'express'
import { randomUUID } from 'crypto'
import config from '../config'

export default function setUpWebSession(): Router {
  const store = new MemoryStore()

  const router = express.Router()
  router.use(
    session({
      store,
      name: 'hmpps-electronic-monitoring-map-image-service.session',
      cookie: { secure: config.https, sameSite: 'lax', maxAge: config.session.expiryMinutes * 60 * 1000 },
      secret: config.session.secret,
      resave: false,
      saveUninitialized: false,
      rolling: true,
    }),
  )

  router.use((req, res, next) => {
    const headerName = 'X-Request-Id'
    const oldValue = req.get(headerName)
    const id = oldValue === undefined ? randomUUID() : oldValue

    res.set(headerName, id)
    req.id = id

    next()
  })

  return router
}
