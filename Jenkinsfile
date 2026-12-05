pipeline {
  agent any
  options {
    disableConcurrentBuilds()
    timestamps()
    skipDefaultCheckout()
  }
  parameters {
    booleanParam(name: 'DEPLOY', defaultValue: false, description: 'Deploy to a local Kubernetes context')
    string(name: 'KUBE_CONTEXT', defaultValue: 'docker-desktop', description: 'docker-desktop or kind-<name>')
  }
  stages {
    stage('Checkout') {
      steps {
        checkout scm
        script {
          env.APP_IMAGE = "recruitment-mvp:ci-${env.BUILD_NUMBER}-${env.GIT_COMMIT.take(8)}"
        }
      }
    }
    stage('Type check and unit tests') {
      steps {
        bat 'npm.cmd ci && npm.cmd run check && npm.cmd test'
      }
    }
    stage('Docker build') {
      steps {
        bat 'docker build -t "%APP_IMAGE%" .'
      }
    }
    stage('Integration test') {
      environment {
        WEB_PORT = '18080'
        BASE_URL = 'http://127.0.0.1:18080'
        DEMO_PASSWORD = 'recruit-demo'
      }
      steps {
        bat 'docker compose -p recruitment-ci -f infra/compose.yml up -d --no-build --wait --wait-timeout 180'
        bat 'npm.cmd run smoke'
      }
      post {
        failure {
          bat 'docker compose -p recruitment-ci -f infra/compose.yml logs --tail 60'
        }
        always {
          bat 'docker compose -p recruitment-ci -f infra/compose.yml down'
        }
      }
    }
    stage('Kubernetes deploy') {
      when { expression { params.DEPLOY } }
      steps {
        powershell '.\\scripts\\deploy.ps1 -Image $env:APP_IMAGE -Context $env:KUBE_CONTEXT'
      }
    }
  }
}
