export const GET_VERSION = 'app:get-version'

export interface DesktopApi {
  getVersion(): Promise<string>
}
