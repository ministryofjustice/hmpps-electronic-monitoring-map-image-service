import { AuthenticationClient, InMemoryTokenStore } from '@ministryofjustice/hmpps-auth-clients'
import config from '../config'
import logger from '../../logger'
import applicationInfoSupplier from '../applicationInfo'

const applicationInfo = applicationInfoSupplier()

export const dataAccess = () => {
  const hmppsAuthClient = new AuthenticationClient(config.apis.hmppsAuth, logger, new InMemoryTokenStore())

  return {
    applicationInfo,
    hmppsAuthClient,
  }
}

export type DataAccess = ReturnType<typeof dataAccess>

export { AuthenticationClient }
