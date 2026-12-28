package service

import "errors"

// Sentinel errors returned by the service layer and mapped to HTTP responses by handlers.
var (
	ErrEmailExists        = errors.New("service: email already exists")
	ErrInvalidCredentials = errors.New("service: invalid credentials")
	ErrUserDisabled       = errors.New("service: user disabled")
	ErrNotFound           = errors.New("service: not found")
	ErrConflict           = errors.New("service: conflict")
	ErrIntentForbidden    = errors.New("service: intent action forbidden")
	ErrEmbeddingFailed    = errors.New("service: embedding failed")
	ErrInvalidToken       = errors.New("service: invalid token")
)

// ValidationError carries a user-facing validation message.
type ValidationError struct {
	Message string
}

func (e *ValidationError) Error() string { return e.Message }

func NewValidationError(message string) error { return &ValidationError{Message: message} }
