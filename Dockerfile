FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-jammy
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 storix && useradd --uid 10001 --gid storix --no-create-home storix \
    && mkdir -p /app /data/node && chown -R storix:storix /app /data
WORKDIR /app
COPY --from=build /build/target/*.jar /app/storix.jar
USER storix
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=45s --retries=5 CMD curl -fsS http://127.0.0.1:${PORT:-8080}/actuator/health || exit 1
ENTRYPOINT ["java","-jar","/app/storix.jar"]
