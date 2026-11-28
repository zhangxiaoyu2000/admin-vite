export interface LoginRequestData {
  /** 用户名 */
  username: string
  /** 密码 */
  password: string
}

export interface LoginUserInfo {
  id: number
  username: string
  display_name: string
}

/** POST /login 响应（FastAPI 无统一响应包装） */
export interface LoginResponseData {
  access_token: string
  token_type: "Bearer"
  expires_in: number
  user: LoginUserInfo
  roles: string[]
  permissions: string[]
}
