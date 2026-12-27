package security

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"semantic-job-matc/server/internal/model"
)

func TestTokenClaims(t *testing.T) {
	manager := NewTokenManager("test-token-signing-key", 1)
	u := model.User{ID: 42, Email: "seeker@example.local", Role: "seeker", TokenVersion: 3}
	token, err := manager.Sign(u)
	if err != nil {
		t.Fatal(err)
	}
	claims, err := manager.Parse(token)
	if err != nil || claims.UserID != u.ID || claims.Role != u.Role || claims.TokenVersion != 3 {
		t.Fatalf("unexpected claims: %v, %v", claims, err)
	}
	payload, err := json.Marshal(claims)
	if err != nil || strings.Contains(string(payload), u.Email) || claims.ExpiresAt.Sub(claims.IssuedAt.Time) != time.Hour {
		t.Fatalf("claims contain personal information or invalid lifetime: %s, %v", payload, err)
	}
	if _, err := NewTokenManager("other-test-signing-key", 1).Parse(token); err == nil {
		t.Fatal("token signed with a different key accepted")
	}
}

func TestTokenPolicy(t *testing.T) {
	manager := NewTokenManager("test-token-signing-key", 1)
	now := time.Now()
	for _, tc := range []struct {
		name   string
		change func(*Claims)
	}{
		{"missing expiration", func(c *Claims) { c.ExpiresAt = nil }},
		{"expired", func(c *Claims) { c.ExpiresAt = jwt.NewNumericDate(now.Add(-time.Minute)) }},
		{"missing issuance", func(c *Claims) { c.IssuedAt = nil }},
		{"future issuance", func(c *Claims) { c.IssuedAt = jwt.NewNumericDate(now.Add(time.Minute)) }},
		{"wrong issuer", func(c *Claims) { c.Issuer = "other-service" }},
		{"wrong subject", func(c *Claims) { c.Subject = "7" }},
		{"missing role", func(c *Claims) { c.Role = "" }},
		{"invalid version", func(c *Claims) { c.TokenVersion = -1 }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			claims := Claims{UserID: 1, Role: "seeker", RegisteredClaims: jwt.RegisteredClaims{
				Issuer: issuer, Subject: "1", IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour)),
			}}
			tc.change(&claims)
			token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(manager.secret)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := manager.Parse(token); err == nil {
				t.Fatal("expected rejection")
			}
		})
	}
}
