/** GET /me 响应（FastAPI 无统一响应包装） */
export interface CurrentUserResponseData {
  id: number
  username: string
  roles: string[]
  permissions: string[]
  exp: number
}
