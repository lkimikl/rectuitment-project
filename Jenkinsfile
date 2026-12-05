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
        script {
          def revision = checkout scm
          env.APP_IMAGE = "recruitment-mvp:ci-${env.BUILD_NUMBER}-${revision.GIT_COMMIT.take(8)}"
        }
      }
    }
    stage('Type check and unit tests') {
      steps {
        pwsh '''
          $npm = if ($IsWindows) { 'npm.cmd' } else { 'npm' }
          foreach ($command in @(@('ci'), @('run', 'check'), @('test'))) {
            & $npm @command
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
          }
        '''
      }
    }
    stage('Docker build') {
      steps {
        pwsh 'docker build -t $env:APP_IMAGE .'
      }
    }
    stage('Integration test on Docker Compose') {
      environment {
        WEB_PORT = '18080'
        BASE_URL = 'http://127.0.0.1:18080'
        DEMO_PASSWORD = 'recruit-demo'
      }
      steps {
        pwsh 'docker compose -p recruitment-ci -f infra/compose.yml up -d --no-build --wait --wait-timeout 180'
        pwsh 'node scripts/smoke.mjs'
      }
      post {
        failure {
          pwsh 'docker compose -p recruitment-ci -f infra/compose.yml logs --tail 60'
        }
        always {
          pwsh 'docker compose -p recruitment-ci -f infra/compose.yml down'
        }
      }
    }
    stage('Kubernetes deploy and smoke test') {
      when { expression { params.DEPLOY || env.CI_KUBE_CONTEXT } }
      steps {
        pwsh '''
          $context = if ($env:CI_KUBE_CONTEXT) { $env:CI_KUBE_CONTEXT } else { $env:KUBE_CONTEXT }
          ./scripts/deploy.ps1 -Image $env:APP_IMAGE -Context $context
          ./scripts/verify-kubernetes.ps1 -Context $context
        '''
      }
    }
  }
}
