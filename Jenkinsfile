pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    triggers {
        githubPush()
    }

    parameters {
        booleanParam(
            name: 'BUILD_ALL',
            defaultValue: false,
            description: 'Force build/scan/push for all 10 microservices'
        )
        string(
            name: 'PROD_CLUSTER_NAME',
            defaultValue: 'cinebook-dev-eks',
            description: 'EKS cluster hosting cinebook-prod (change to cinebook-prod-eks if separate)'
        )
    }

    environment {
        AWS_REGION          = 'ap-south-1'
        AWS_ACCOUNT_ID      = credentials('cinebook-aws-account-id') // Replace Jenkins credential ID or set <ACCOUNT_ID>
        ECR_REGISTRY        = "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
        EKS_CLUSTER_DEV     = 'cinebook-dev-eks'
        EKS_CLUSTER_PROD    = "${params.PROD_CLUSTER_NAME}"
        DEV_NAMESPACE       = 'cinebook-dev'
        PROD_NAMESPACE      = 'cinebook-prod'
        TRIVY_SEVERITY      = 'HIGH,CRITICAL'
    }

    stages {
        stage('Detect Changed Services') {
            steps {
                script {
                    def allServices = [
                        'frontend', 'api-gateway', 'auth', 'user', 'movie',
                        'theatre', 'show', 'seat-lock', 'booking', 'payment'
                    ]

                    env.IMAGE_TAG = sh(
                        script: 'git rev-parse --short HEAD',
                        returnStdout: true
                    ).trim()

                    def changed = []
                    def hasParent = sh(
                        script: 'git rev-parse --verify HEAD~1 >/dev/null 2>&1',
                        returnStatus: true
                    ) == 0

                    if (params.BUILD_ALL || !hasParent) {
                        changed = allServices
                    } else {
                        def diffFiles = sh(
                            script: 'git diff --name-only HEAD~1 HEAD',
                            returnStdout: true
                        ).trim().split('\n')

                        allServices.each { svc ->
                            if (diffFiles.any { it.startsWith("services/${svc}/") }) {
                                changed.add(svc)
                            }
                        }
                    }

                    env.CHANGED_SERVICES = changed.join(',')
                    echo "Commit SHA Tag: ${env.IMAGE_TAG}"
                    echo "Changed Services: ${env.CHANGED_SERVICES ?: 'NONE'}"
                }
            }
        }

        stage('Build Docker Images') {
            when {
                expression { return env.CHANGED_SERVICES?.trim() }
            }
            steps {
                script {
                    def services = env.CHANGED_SERVICES.split(',')
                    def builds = [:]
                    services.each { svc ->
                        def imageRef = "${env.ECR_REGISTRY}/cinebook/${svc}:${env.IMAGE_TAG}"
                        builds[svc] = {
                            sh "docker build -t ${imageRef} services/${svc}"
                        }
                    }
                    parallel builds
                }
            }
        }

        stage('Trivy Security Scan') {
            when {
                expression { return env.CHANGED_SERVICES?.trim() }
            }
            steps {
                script {
                    def services = env.CHANGED_SERVICES.split(',')
                    services.each { svc ->
                        def imageRef = "${env.ECR_REGISTRY}/cinebook/${svc}:${env.IMAGE_TAG}"
                        sh """
                            trivy image \
                              --exit-code 1 \
                              --severity ${env.TRIVY_SEVERITY} \
                              --ignore-unfixed \
                              --no-progress \
                              ${imageRef}
                        """
                    }
                }
            }
        }

        stage('Push Images to ECR') {
            when {
                expression { return env.CHANGED_SERVICES?.trim() }
            }
            steps {
                withCredentials([[
                    $class: 'AmazonWebServicesCredentialsBinding',
                    credentialsId: 'cinebook-aws-creds'
                ]]) {
                    script {
                        sh """
                            aws ecr get-login-password --region ${env.AWS_REGION} \
                              | docker login --username AWS --password-stdin ${env.ECR_REGISTRY}
                        """
                        def services = env.CHANGED_SERVICES.split(',')
                        services.each { svc ->
                            def imageRef = "${env.ECR_REGISTRY}/cinebook/${svc}:${env.IMAGE_TAG}"
                            sh "docker push ${imageRef}"
                        }
                    }
                }
            }
        }

        stage('Helm Lint') {
            steps {
                sh """
                    for d in helm/cinebook/charts/*; do
                      helm dependency update "\$d" >/dev/null
                    done
                    helm lint helm/cinebook -f helm/cinebook/values-dev.yaml
                    helm lint helm/cinebook -f helm/cinebook/values-prod.yaml
                """
            }
        }

        stage('Deploy to Dev') {
            steps {
                withCredentials([
                    [$class: 'AmazonWebServicesCredentialsBinding', credentialsId: 'cinebook-aws-creds'],
                    string(credentialsId: 'cinebook-dev-database-url', variable: 'DEV_DATABASE_URL'),
                    string(credentialsId: 'cinebook-dev-rabbitmq-url', variable: 'DEV_RABBITMQ_URL'),
                    string(credentialsId: 'cinebook-dev-jwt-secret', variable: 'DEV_JWT_SECRET')
                ]) {
                    script {
                        def setFlags = ["--set global.imageRegistry=${env.ECR_REGISTRY}"]
                        if (env.CHANGED_SERVICES?.trim()) {
                            env.CHANGED_SERVICES.split(',').each { svc ->
                                setFlags.add("--set ${svc}.image.tag=${env.IMAGE_TAG}")
                            }
                        }
                        def overrideArgs = setFlags.join(' ')

                        sh """
                            aws eks update-kubeconfig --region ${env.AWS_REGION} --name ${env.EKS_CLUSTER_DEV}
                            if helm status cinebook -n ${env.DEV_NAMESPACE} >/dev/null 2>&1 && [ "${params.BUILD_ALL}" != "true" ]; then
                              helm upgrade cinebook helm/cinebook \
                                --namespace ${env.DEV_NAMESPACE} \
                                --reuse-values \
                                ${overrideArgs} \
                                --set-string secrets.databaseUrl="\$DEV_DATABASE_URL" \
                                --set-string secrets.rabbitmqUrl="\$DEV_RABBITMQ_URL" \
                                --set-string secrets.jwtSecret="\$DEV_JWT_SECRET" \
                                --atomic \
                                --timeout 5m
                            else
                              helm upgrade --install cinebook helm/cinebook \
                                --namespace ${env.DEV_NAMESPACE} \
                                --create-namespace \
                                -f helm/cinebook/values-dev.yaml \
                                --set global.imageTag=${env.IMAGE_TAG} \
                                ${overrideArgs} \
                                --set-string secrets.databaseUrl="\$DEV_DATABASE_URL" \
                                --set-string secrets.rabbitmqUrl="\$DEV_RABBITMQ_URL" \
                                --set-string secrets.jwtSecret="\$DEV_JWT_SECRET" \
                                --atomic \
                                --timeout 5m
                            fi
                        """
                    }
                }
            }
        }

        stage('Smoke Test (Dev)') {
            steps {
                withCredentials([[
                    $class: 'AmazonWebServicesCredentialsBinding',
                    credentialsId: 'cinebook-aws-creds'
                ]]) {
                    sh """
                        kubectl get pods -n ${env.DEV_NAMESPACE}
                        kubectl rollout status deployment/cinebook-api-gateway -n ${env.DEV_NAMESPACE} --timeout=120s
                        kubectl rollout status deployment/cinebook-seat-lock -n ${env.DEV_NAMESPACE} --timeout=120s
                        kubectl rollout status deployment/cinebook-booking -n ${env.DEV_NAMESPACE} --timeout=120s
                        kubectl run smoke-check-${env.BUILD_NUMBER} \
                          --namespace ${env.DEV_NAMESPACE} \
                          --rm -i --restart=Never \
                          --image=curlimages/curl:8.10.1 -- \
                          sh -c "curl -sf http://cinebook-frontend/health && curl -sf http://cinebook-api-gateway:3000/health"
                    """
                }
            }
        }

        stage('Manual Approval for Prod') {
            options {
                timeout(time: 30, unit: 'MINUTES')
            }
            steps {
                input(
                    message: "Promote CineBook (${env.IMAGE_TAG}) to Production?",
                    ok: 'Approve Production Deploy'
                )
            }
        }

        stage('Deploy to Prod') {
            steps {
                withCredentials([[
                    $class: 'AmazonWebServicesCredentialsBinding',
                    credentialsId: 'cinebook-aws-creds'
                ]]) {
                    script {
                        def setFlags = ["--set global.imageRegistry=${env.ECR_REGISTRY}"]
                        if (env.CHANGED_SERVICES?.trim()) {
                            env.CHANGED_SERVICES.split(',').each { svc ->
                                setFlags.add("--set ${svc}.image.tag=${env.IMAGE_TAG}")
                            }
                        }
                        def overrideArgs = setFlags.join(' ')

                        sh """
                            aws eks update-kubeconfig --region ${env.AWS_REGION} --name ${env.EKS_CLUSTER_PROD}
                            if helm status cinebook -n ${env.PROD_NAMESPACE} >/dev/null 2>&1 && [ "${params.BUILD_ALL}" != "true" ]; then
                              helm upgrade cinebook helm/cinebook \
                                --namespace ${env.PROD_NAMESPACE} \
                                --reuse-values \
                                ${overrideArgs} \
                                --atomic \
                                --timeout 5m
                            else
                              helm upgrade --install cinebook helm/cinebook \
                                --namespace ${env.PROD_NAMESPACE} \
                                --create-namespace \
                                -f helm/cinebook/values-prod.yaml \
                                --set global.imageTag=${env.IMAGE_TAG} \
                                ${overrideArgs} \
                                --atomic \
                                --timeout 5m
                            fi
                            kubectl rollout status deployment/cinebook-api-gateway -n ${env.PROD_NAMESPACE} --timeout=120s
                        """
                    }
                }
            }
        }
    }

    post {
        always {
            sh "docker logout ${env.ECR_REGISTRY} >/dev/null 2>&1 || true"
        }
    }
}
