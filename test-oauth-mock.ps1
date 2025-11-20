# Mock OAuth2 Endpoint for Development
# This simulates Google OAuth callback for local testing

Write-Host "`n=== Mock OAuth2 Test ===" -ForegroundColor Cyan
Write-Host "Simulating Google OAuth callback...`n" -ForegroundColor Yellow

$mockGoogleProfile = @{
    id = "mock-google-id-12345"
    email = "testuser@gmail.com"
    name = "Test User"
    given_name = "Test"
    family_name = "User"
    picture = "https://via.placeholder.com/150"
}

$body = @{
    googleId = $mockGoogleProfile.id
    email = $mockGoogleProfile.email
    name = $mockGoogleProfile.name
    firstName = $mockGoogleProfile.given_name
    lastName = $mockGoogleProfile.family_name
} | ConvertTo-Json

Write-Host "Mock Google Profile:" -ForegroundColor Gray
Write-Host $body -ForegroundColor Gray

Write-Host "`nNote: This would normally come from Google OAuth" -ForegroundColor Yellow
Write-Host "To test with real Google OAuth, you need to:" -ForegroundColor Yellow
Write-Host "1. Create OAuth credentials in Google Cloud Console" -ForegroundColor White
Write-Host "2. Enable Google+ API or Google Identity" -ForegroundColor White
Write-Host "3. Configure OAuth Consent Screen" -ForegroundColor White
Write-Host "4. Add redirect URI: http://localhost:3000/auth/external/callback" -ForegroundColor White
Write-Host "5. Update GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env" -ForegroundColor White
