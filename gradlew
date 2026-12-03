
#!/bin/sh

##############################################################################
# Gradle Wrapper - Linux / macOS / GitHub Actions
##############################################################################

APP_HOME=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)

CLASSPATH="$APP_HOME/gradle/wrapper/gradle-wrapper.jar"

if [ ! -f "$CLASSPATH" ]; then
    echo "ERROR: gradle-wrapper.jar not found!"
    echo "Expected location: $CLASSPATH"
    exit 1
fi

if ! command -v java >/dev/null 2>&1; then
    echo "ERROR: Java is not installed or not available in PATH."
    exit 1
fi

exec java \
    ${JAVA_OPTS:-} \
    ${GRADLE_OPTS:-} \
    -classpath "$CLASSPATH" \
    org.gradle.wrapper.GradleWrapperMain \
    "$@"
