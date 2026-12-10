# Build context is the repository root (see render.yaml)
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY backend/pom.xml backend/pom.xml
RUN mvn -B -f backend/pom.xml dependency:go-offline
COPY backend/src backend/src
RUN mvn -B -f backend/pom.xml -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/backend/target/*.jar app.jar
COPY database/migrations /app/migrations
ENV FLYWAY_LOCATIONS=filesystem:/app/migrations
EXPOSE 8080
ENTRYPOINT ["java","-jar","/app/app.jar"]
