package security

import (
	"errors"
	"strconv"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"semantic-job-matc/server/internal/model"
)

const issuer = "semantic-job-matc"

// Claims is the JWT payload used by access tokens.
type Claims struct {
	UserID       int64  `json:"uid"`
	Role         string `json:"role"`
	TokenVersion int64  `json:"ver"`
	jwt.RegisteredClaims
}

// TokenManager signs and verifies JWT access tokens.
type TokenManager struct {
	secret      []byte
	expireHours int
}

func NewTokenManager(secret string, expireHours int) *TokenManager {
	if expireHours <= 0 {
		expireHours = 24
	}
	return &TokenManager{secret: []byte(secret), expireHours: expireHours}
}

func (m *TokenManager) Sign(u model.User) (string, error) {
	now := time.Now()
	claims := Claims{
		UserID:       u.ID,
		Role:         u.Role,
		TokenVersion: u.TokenVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    issuer,
			Subject:   strconv.FormatInt(u.ID, 10),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(time.Duration(m.expireHours) * time.Hour)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(m.secret)
}

func (m *TokenManager) Parse(tokenStr string) (*Claims, error) {
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(*jwt.Token) (any, error) {
		return m.secret, nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithIssuer(issuer), jwt.WithExpirationRequired(), jwt.WithIssuedAt(), jwt.WithStrictDecoding())
	if err != nil || !token.Valid || claims.IssuedAt == nil || claims.UserID <= 0 ||
		claims.Subject != strconv.FormatInt(claims.UserID, 10) || claims.Role == "" || claims.TokenVersion < 0 {
		return nil, errors.New("invalid or expired token")
	}
	return claims, nil
}
