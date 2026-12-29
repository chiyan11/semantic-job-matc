package model

import "time"

// Role identifies the kind of platform user.
type Role string

const (
	RoleSeeker   Role = "seeker"
	RoleEmployer Role = "employer"
	RoleAdmin    Role = "admin"
)

type User struct {
	ID           int64     `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	Disabled     bool      `json:"disabled"`
	TokenVersion int64     `json:"-"`
	Name         string    `json:"name"`
	Role         string    `json:"role"`
	CreatedAt    time.Time `json:"createdAt"`
}

type Profile struct {
	User
	Phone      string `json:"phone"`
	Bio        string `json:"bio"`
	ResumeText string `json:"resumeText"`
}

// ManagedProfile excludes the resume from administrative profile access.
type ManagedProfile struct {
	User
	Phone string `json:"phone"`
	Bio   string `json:"bio"`
}

type SeekerPreference struct {
	TargetTitle string `json:"targetTitle" binding:"required" minLength:"2" maxLength:"100"`
	City        string `json:"city" maxLength:"50"`
	Visibility  string `json:"visibility" enums:"private,employers" default:"private"`
}

type SeekerProfile struct {
	ID         int64             `json:"id"`
	Email      string            `json:"email"`
	Name       string            `json:"name"`
	Phone      string            `json:"phone"`
	Bio        string            `json:"bio"`
	ResumeText string            `json:"resumeText"`
	CreatedAt  time.Time         `json:"createdAt"`
	Preference *SeekerPreference `json:"preference,omitempty"`
}

type Employer struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Bio  string `json:"bio"`
}

type Job struct {
	ID          int64     `json:"id"`
	EmployerID  int64     `json:"employerId"`
	Title       string    `json:"title"`
	Company     string    `json:"company"`
	City        string    `json:"city"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"createdAt"`
}

type ManagedJob struct {
	Job
	Status  string `json:"status" enums:"open,closed"`
	Indexed bool   `json:"indexed"`
}

type Recommendation struct {
	Job
	Score float64 `json:"score"`
}

type Intent struct {
	ID        int64     `json:"id"`
	JobID     int64     `json:"jobId"`
	JobTitle  string    `json:"jobTitle"`
	Company   string    `json:"company"`
	SeekerID  int64     `json:"seekerId"`
	Seeker    string    `json:"seekerName"`
	Message   string    `json:"message"`
	Status    string    `json:"status" enums:"pending,accepted,rejected,withdrawn"`
	CreatedAt time.Time `json:"createdAt"`
}

type News struct {
	ID        int64     `json:"id"`
	Title     string    `json:"title"`
	Category  string    `json:"category"`
	Content   string    `json:"content"`
	AuthorID  *int64    `json:"authorId,omitempty"`
	Author    string    `json:"author"`
	CreatedAt time.Time `json:"createdAt"`
}

type JobFair struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	City        string    `json:"city"`
	Venue       string    `json:"venue"`
	EventDate   string    `json:"eventDate"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"createdAt"`
}

type PartTimeJob struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	Company     string    `json:"company"`
	City        string    `json:"city"`
	Salary      string    `json:"salary"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"createdAt"`
}

type FavoriteJob struct {
	Job
	FavoritedAt time.Time `json:"favoritedAt"`
}

type AuditLog struct {
	ID        int64     `json:"id"`
	UserID    *int64    `json:"userId,omitempty"`
	UserName  string    `json:"userName"`
	Action    string    `json:"action"`
	Detail    string    `json:"detail"`
	CreatedAt time.Time `json:"createdAt"`
}

type Stats struct {
	Users       int `json:"users"`
	Seekers     int `json:"seekers"`
	Employers   int `json:"employers"`
	Jobs        int `json:"jobs"`
	Embeddings  int `json:"embeddings"`
	Intents     int `json:"intents"`
	Invitations int `json:"invitations"`
	News        int `json:"news"`
	JobFairs    int `json:"jobFairs"`
	PartTime    int `json:"partTimeJobs"`
	Favorites   int `json:"favorites"`
}

type MyStats struct {
	IntentsSent         int `json:"intentsSent"`
	Favorites           int `json:"favorites"`
	JobsPublished       int `json:"jobsPublished"`
	IntentsReceived     int `json:"intentsReceived"`
	InvitationsSent     int `json:"invitationsSent"`
	InvitationsReceived int `json:"invitationsReceived"`
	ResumeChars         int `json:"resumeChars"`
}
