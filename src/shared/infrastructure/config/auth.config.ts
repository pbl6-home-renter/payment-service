export interface AuthConfig {
  /** Identity-Service JWKS endpoint. Takes precedence over `publicKey`. */
  jwksUrl: string;
  /** PEM public key; also verifies tokens when the configured JWKS is unavailable. */
  publicKey: string;
  issuer: string;
  audience: string;
  /** Shared secret for `internal/*` service-to-service endpoints. Empty disables them. */
  serviceToken: string;
}
