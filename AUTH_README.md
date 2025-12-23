# Authentication Setup

## Supabase Setup

1. Create a Supabase project at https://supabase.com
2. Go to SQL Editor and run the schema from `supabase-schema.sql`
3. Get your credentials from Settings > API:
   - Project URL
   - Anon/Public Key
4. Update `.env` file with your credentials

## Environment Variables

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_ANON_KEY=your_supabase_anon_key
JWT_SECRET=your-secret-key-change-in-production
```

## API Endpoints

### POST /api/auth/signup
Create new user account
```json
{
  "email": "user@example.com",
  "password": "password123",
  "name": "John Doe"
}
```

### POST /api/auth/login
Login existing user
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

### GET /api/auth/profile
Get user profile (requires authentication)
```
Headers: Authorization: Bearer <token>
```

## Frontend Usage

```javascript
// Signup
const response = await fetch('http://localhost:3001/api/auth/signup', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, name })
});
const { user, token } = await response.json();

// Login
const response = await fetch('http://localhost:3001/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password })
});
const { user, token } = await response.json();

// Get Profile
const response = await fetch('http://localhost:3001/api/auth/profile', {
  headers: { 'Authorization': `Bearer ${token}` }
});
const { user } = await response.json();
```
