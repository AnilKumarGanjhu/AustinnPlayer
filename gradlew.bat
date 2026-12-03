
@echo off
setlocal

REM Gradle Wrapper - Windows

set "APP_HOME=%~dp0"
set "CLASSPATH=%APP_HOME%gradle\wrapper\gradle-wrapper.jar"

if not exist "%CLASSPATH%" (
    echo ERROR: gradle-wrapper.jar not found!
    echo Expected location: %CLASSPATH%
    exit /b 1
)

where java >nul 2>nul

if errorlevel 1 (
    echo ERROR: Java is not installed or not available in PATH.
    exit /b 1
)

java %JAVA_OPTS% %GRADLE_OPTS% ^
    -classpath "%CLASSPATH%" ^
    org.gradle.wrapper.GradleWrapperMain %*

exit /b %ERRORLEVEL%
