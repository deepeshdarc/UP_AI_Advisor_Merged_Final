@echo off
setlocal EnableExtensions

echo ============================================================
echo        UP AI ADVISOR - GITHUB FINAL UPLOAD
echo ============================================================
echo.

cd /d "D:\AI Tool\UP_AI_Advisor_Merged_Final"

if errorlevel 1 (
    echo [ERROR] Project folder not found.
    pause
    exit /b 1
)

echo [1/8] Checking Git...
git --version
if errorlevel 1 (
    echo.
    echo [ERROR] Git is not installed / not available in PATH.
    echo Install Git for Windows first.
    pause
    exit /b 1
)

echo.
echo [2/8] Creating/refreshing .gitignore...

(
echo # Dependencies
echo node_modules/
echo.
echo # Environment / secrets
echo .env
echo .env.*
echo !.env.example
echo.
echo # Runtime data
echo .data/
echo storage/
echo logs/
echo tmp/
echo temp/
echo.
echo # Local databases / generated runtime files
echo *.db
echo *.sqlite
echo *.sqlite3
echo.
echo # Uploads / user-generated files
echo public/uploads/
echo.
echo # OS / editor
echo Thumbs.db
echo .DS_Store
echo .vscode/
echo.
echo # Local reports / generated temporary output
echo *.log
echo npm-debug.log*
echo.
echo # Test generated output
echo coverage/
echo.
echo # Local model/cache files
echo *.gguf
echo *.bin
echo *.safetensors
echo.
echo # ZIP packages
echo *.zip
) > .gitignore

echo.
echo [3/8] Initializing Git repository if needed...

if not exist ".git" (
    git init
)

git branch -M main

echo.
echo [4/8] Checking sensitive files...

if exist ".env" (
    echo [WARNING] .env exists. It will be ignored by Git.
)

if exist "node_modules" (
    echo [INFO] node_modules found. It will NOT be uploaded.
)

echo.
echo [5/8] Adding project files...

git add .

echo.
echo [6/8] Showing files that will be committed...
git status --short

echo.
echo ============================================================
echo IMPORTANT:
echo Check the above list.
echo node_modules, .env, runtime storage and ZIP files
echo should NOT appear there.
echo ============================================================
echo.

git diff --cached --name-only

echo.
set /p CONFIRM="Type YES to create the commit: "

if /I not "%CONFIRM%"=="YES" (
    echo.
    echo Upload cancelled.
    pause
    exit /b 0
)

echo.
echo [7/8] Creating final commit...

git commit -m "Release: UP AI Advisor production candidate"

if errorlevel 1 (
    echo.
    echo [INFO] Nothing new to commit OR Git identity is not configured.
    echo.
    echo If Git asks for identity, run:
    echo git config --global user.name "Your Name"
    echo git config --global user.email "your-email@example.com"
    echo.
    pause
    exit /b 1
)

echo.
echo [8/8] Connecting GitHub remote...
echo.
echo IMPORTANT:
echo Replace YOUR_GITHUB_USERNAME and YOUR_REPO_NAME below.
echo.

set /p GHUSER="Enter your GitHub username: "
set /p GHREPO="Enter your GitHub repository name: "

if "%GHUSER%"=="" (
    echo [ERROR] GitHub username is empty.
    pause
    exit /b 1
)

if "%GHREPO%"=="" (
    echo [ERROR] Repository name is empty.
    pause
    exit /b 1
)

git remote remove origin 2>nul
git remote add origin "https://github.com/%GHUSER%/%GHREPO%.git"

echo.
echo Remote:
git remote -v

echo.
echo ============================================================
echo PUSHING FINAL BUILD TO GITHUB...
echo ============================================================
echo.

git push -u origin main

if errorlevel 1 (
    echo.
    echo ============================================================
    echo [ERROR] GitHub push failed.
    echo ============================================================
    echo.
    echo Common reasons:
    echo 1. Repository does not exist.
    echo 2. GitHub authentication is required.
    echo 3. Repository name/username is wrong.
    echo 4. Remote repository is not empty.
    echo.
    echo If GitHub repo already contains files, use a truly EMPTY repo
    echo or tell me the exact error shown above.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo             GITHUB UPLOAD SUCCESSFUL
echo ============================================================
echo.
echo Repository:
echo https://github.com/%GHUSER%/%GHREPO%
echo.
echo Branch:
echo main
echo.
echo ============================================================
pause