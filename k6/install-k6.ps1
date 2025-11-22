<#
.SYNOPSIS
    Instala k6 en Windows usando winget o Chocolatey

.DESCRIPTION
    Script para instalar k6 Load Testing Tool en Windows.
    Intenta instalar con winget primero, luego con Chocolatey.

.EXAMPLE
    .\install-k6.ps1
#>

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  K6 Installation Script" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# Verificar si k6 ya está instalado
$k6Installed = Get-Command k6 -ErrorAction SilentlyContinue

if ($k6Installed) {
    Write-Host "✅ k6 is already installed!" -ForegroundColor Green
    Write-Host ""
    k6 version
    Write-Host ""
    Write-Host "If you want to reinstall, uninstall first with:" -ForegroundColor Yellow
    Write-Host "  winget uninstall k6" -ForegroundColor Yellow
    Write-Host "  or" -ForegroundColor Yellow
    Write-Host "  choco uninstall k6" -ForegroundColor Yellow
    exit 0
}

Write-Host "k6 is not installed. Attempting to install..." -ForegroundColor Yellow
Write-Host ""

# Método 1: winget (Windows Package Manager)
Write-Host "Method 1: Trying winget..." -ForegroundColor Cyan
$wingetInstalled = Get-Command winget -ErrorAction SilentlyContinue

if ($wingetInstalled) {
    Write-Host "winget is available. Installing k6..." -ForegroundColor Green
    try {
        winget install k6 --accept-source-agreements --accept-package-agreements
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host ""
            Write-Host "✅ k6 installed successfully with winget!" -ForegroundColor Green
            Write-Host ""
            Write-Host "⚠️  Important: You may need to restart your terminal/PowerShell" -ForegroundColor Yellow
            Write-Host "    for the k6 command to be available in PATH." -ForegroundColor Yellow
            Write-Host ""
            Write-Host "To verify installation, close and reopen PowerShell, then run:" -ForegroundColor Cyan
            Write-Host "  k6 version" -ForegroundColor White
            exit 0
        }
    } catch {
        Write-Host "❌ winget installation failed." -ForegroundColor Red
    }
} else {
    Write-Host "winget is not available." -ForegroundColor Yellow
}

Write-Host ""

# Método 2: Chocolatey
Write-Host "Method 2: Trying Chocolatey..." -ForegroundColor Cyan
$chocoInstalled = Get-Command choco -ErrorAction SilentlyContinue

if ($chocoInstalled) {
    Write-Host "Chocolatey is available. Installing k6..." -ForegroundColor Green
    try {
        choco install k6 -y
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host ""
            Write-Host "✅ k6 installed successfully with Chocolatey!" -ForegroundColor Green
            Write-Host ""
            Write-Host "⚠️  Important: You may need to restart your terminal/PowerShell" -ForegroundColor Yellow
            Write-Host "    for the k6 command to be available in PATH." -ForegroundColor Yellow
            Write-Host ""
            Write-Host "To verify installation, close and reopen PowerShell, then run:" -ForegroundColor Cyan
            Write-Host "  k6 version" -ForegroundColor White
            exit 0
        }
    } catch {
        Write-Host "❌ Chocolatey installation failed." -ForegroundColor Red
    }
} else {
    Write-Host "Chocolatey is not available." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "============================================" -ForegroundColor Red
Write-Host "  ❌ Automatic installation failed" -ForegroundColor Red
Write-Host "============================================" -ForegroundColor Red
Write-Host ""
Write-Host "Please install k6 manually using one of these methods:" -ForegroundColor Yellow
Write-Host ""

Write-Host "Option 1: Download installer from k6.io" -ForegroundColor Cyan
Write-Host "  1. Visit: https://k6.io/docs/get-started/installation/" -ForegroundColor White
Write-Host "  2. Download the Windows installer (.msi)" -ForegroundColor White
Write-Host "  3. Run the installer" -ForegroundColor White
Write-Host ""

Write-Host "Option 2: Install winget first, then k6" -ForegroundColor Cyan
Write-Host "  1. Install winget (Windows Package Manager)" -ForegroundColor White
Write-Host "     https://aka.ms/getwinget" -ForegroundColor White
Write-Host "  2. Run: winget install k6" -ForegroundColor White
Write-Host ""

Write-Host "Option 3: Install Chocolatey first, then k6" -ForegroundColor Cyan
Write-Host "  1. Install Chocolatey: https://chocolatey.org/install" -ForegroundColor White
Write-Host "  2. Run: choco install k6 -y" -ForegroundColor White
Write-Host ""

Write-Host "Option 4: Using Scoop" -ForegroundColor Cyan
Write-Host "  1. Install Scoop: https://scoop.sh" -ForegroundColor White
Write-Host "  2. Run: scoop install k6" -ForegroundColor White
Write-Host ""

exit 1
