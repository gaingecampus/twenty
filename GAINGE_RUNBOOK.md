# GAINGE 개발·운영 런북

이 문서는 GAINGE Twenty 포크를 로컬에서 실행하고, 운영·배포할 때 참고하는 개인용 정리입니다.

## 실행에 필요한 것

로컬에서 Twenty를 제대로 띄우려면 아래 구성요소가 필요합니다.

- PostgreSQL: 앱 데이터 저장
- Redis: 큐와 캐시 처리
- Frontend: `twenty-front`
- Backend API: `twenty-server`
- Worker: `twenty-server:worker`

메일 가져오기, 캘린더 동기화, 웹훅, 워크플로우 같은 백그라운드 작업은 워커가 처리합니다.

## 1. 저장소 클론

```bash
git clone https://github.com/twentyhq/twenty.git
cd twenty
```

## 2. Node와 Yarn 준비

Twenty는 `package.json` 기준으로 Node `24.5.0`, Yarn `4.13.0`을 사용합니다.

```bash
nvm install 24.5.0
nvm use 24.5.0
corepack enable
```

## 3. 의존성 설치

```bash
yarn install
```

## 4. PostgreSQL, Redis, 환경 파일, DB 초기화

처음 실행할 때는 setup script를 사용합니다.

```bash
bash packages/twenty-utils/setup-dev-env.sh
```

이 스크립트는 로컬 PostgreSQL/Redis가 있으면 감지해서 사용하고, 필요한 DB와 `.env` 파일, 초기 스키마를 준비합니다.

Docker로 PostgreSQL과 Redis를 띄우고 싶으면 아래처럼 실행합니다.

```bash
bash packages/twenty-utils/setup-dev-env.sh --docker
```

로컬 데이터를 지우고 처음부터 다시 만들고 싶으면 아래 명령을 사용합니다.

```bash
bash packages/twenty-utils/setup-dev-env.sh --reset
```

## 5. 앱 실행

```bash
yarn start
```

`yarn start`는 내부적으로 아래를 실행합니다.

```bash
npx concurrently --kill-others \
  'npx nx run-many -t start -p twenty-server twenty-front' \
  'npx wait-on tcp:3000 && npx nx run twenty-server:worker' \
  'yarn workspace twenty-server alerts:monitor'
```

즉 한 번에 아래 네 가지가 실행됩니다.

- `twenty-front`: 프론트 앱
- `twenty-server`: 백엔드 API 서버
- `twenty-server:worker`: 백그라운드 큐 워커
- `twenty-server alerts:monitor`: API와 독립적인 장애 이메일 감시 프로세스

주의할 점은 `yarn start`가 PostgreSQL과 Redis를 직접 띄우지는 않는다는 것입니다. PostgreSQL과 Redis는 setup script 또는 Docker/로컬 서비스로 먼저 준비되어 있어야 합니다.

## 6. Cron 작업 등록

메일 재수집, 캘린더 동기화, 워크플로우 같은 반복 작업은 Redis 큐에 cron 작업이 등록되어 있어야 실행됩니다.

처음 로컬 환경을 세팅했거나 Redis 데이터를 리셋했다면 아래 명령을 한 번 실행합니다.

```bash
npx nx command-no-deps twenty-server -- cron:register:all
```

성공하면 아래와 비슷한 로그가 표시됩니다.

```text
Successfully registered MessagingMessagesImport cron job
Successfully registered MessagingMessageListFetch cron job
Cron job registration completed: 23 successful, 0 failed
```

메일 자동 재수집에 직접 관련된 cron은 아래 두 가지입니다.

- `MessagingMessageListFetch`: 새 메일 목록 확인
- `MessagingMessagesImport`: 확인된 메일 실제 가져오기

워커가 켜져 있고 cron이 등록되어 있으면 새 메일은 주기적으로 수집됩니다.

## 7. 접속 주소

```text
Frontend: http://localhost:3001
Backend:  http://localhost:3000
```

## 관리자 패널의 시스템 지표와 DB 볼륨

`설정 → 관리자 패널 → 시스템 지표`에서 DB·Redis·API 프로세스 지표를 조회합니다.
일반 지표는 15초마다, 저장 볼륨은 1분마다 수집합니다. 숨겨진 브라우저 탭에서는
자동 조회를 건너뜁니다. 일시정지와 수동 새로고침을 지원하며 수동 새로고침도
볼륨의 1분 캐시를 사용합니다.

- **DB 데이터 사용량**: 연결된 데이터베이스의 테이블·인덱스 등 사용량입니다.
  다른 데이터베이스, WAL, 파일시스템 예약 공간을 포함한 볼륨 전체 사용량과 다릅니다.
- **저장 볼륨 전체 / 여유**: 데이터 디렉터리가 사용하는 저장소의 전체·가용 용량입니다.
  큰 용량은 GiB(1,024³ bytes), 작은 용량은 MiB로 표시합니다.
- **로컬 Docker**: 개발 모드의 localhost DB에 한해 `twenty-dev-db-1`의 공개 포트가
  연결 설정과 일치하는지 확인하고 `/var/lib/postgresql/data`의 파일시스템 용량을 읽습니다.
  Docker 공유 디스크 수치이며 DB 전용 할당량이 아닙니다. 다른 로컬 DB 구성은 조회 불가로 표시합니다.
- **운영 RDS PostgreSQL**: DB 연결 URL의 표준 RDS 엔드포인트에서 인스턴스와 리전을
  식별하고 실제 엔드포인트·포트를 검증합니다. 전체 용량은 `DescribeDBInstances`의
  현재 `AllocatedStorage`, 여유 용량은 CloudWatch `FreeStorageSpace`의 최근 1분 평균입니다.
  5분보다 오래된 CloudWatch 샘플은 채택하지 않으며 실제 볼륨 측정 시각을 표시합니다.
  RDS Proxy·커스텀 DNS·Aurora 및 그 밖의 원격 PostgreSQL은 현재 자동 조회 대상이 아닙니다.
- 조회 권한·Docker 접근이 없거나 조회가 지연되면 볼륨은 `—`와 안내 문구로 표시합니다.
  볼륨 수집 실패 때문에 정상 DB를 장애로 판정하지 않습니다.

운영 앱의 EC2 역할에 `rds:DescribeDBInstances`(해당 DB ARN)와
`cloudwatch:GetMetricStatistics` 조회 권한이 필요합니다. CloudFormation 템플릿에
포함되어 있으므로 **기존 환경은 앱 배포와 별도로 스택/역할 업데이트가 필요**합니다.
Docker 소켓을 운영 앱 컨테이너에 연결할 필요는 없습니다.

공식 기준: [RDS 할당 용량](https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_DBInstance.html),
[CloudWatch RDS 지표](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-metrics.html).

### 서버 스토리지 지표 (AX-1313)

시스템 지표의 서버 스토리지는 API 프로세스의 실행 경로(`process.cwd()`)가 위치한
파일시스템을 15초 갱신 요청마다 조회합니다. 전체·사용·애플리케이션이 사용할 수 있는
여유 용량·사용률·측정 경로를 표시합니다. 사용량은 파일시스템 전체 기준이며
다른 앱과 공유할 수 있습니다. 관리자 예약 공간 때문에 전체에서 사용량을 뺀 값과
표시 여유 공간이 다를 수 있습니다. Docker에서는 컨테이너에서 보이는 실행 경로의
파일시스템을 측정하며, S3 버킷 사용량이나 별도로 마운트된 업로드 볼륨은 포함하지 않습니다.
조회 실패 시 용량은 미확인으로 표시하고 API 메모리·CPU 지표는 유지합니다.
디스크 여유 10% 이하 및 수집 실패는 기존 장애 이메일 알림의 점검 대상입니다.

## 개별로 실행하고 싶을 때

프론트만 실행:

```bash
npx nx start twenty-front
```

백엔드 API만 실행:

```bash
npx nx start twenty-server
```

워커만 실행:

```bash
npx nx run twenty-server:worker
```

## 메일 연동까지 테스트할 때

메일 가져오기를 확인하려면 아래가 모두 떠 있어야 합니다.

```text
PostgreSQL
Redis
twenty-front
twenty-server
twenty-server:worker
```

메일 동기화 흐름은 다음과 같습니다.

```text
프론트에서 계정 설정
-> 백엔드 API가 계정과 채널 저장
-> Redis 큐에 메일 가져오기 작업 등록
-> 워커가 Gmail IMAP/SMTP 등에 연결
-> 가져온 메일을 PostgreSQL에 저장
-> 프론트에서 레코드의 Emails/Inbox 영역에 표시
```

워커가 떠 있지 않으면 계정 상태가 `가져오는 중`에서 오래 머물 수 있습니다.

cron 작업이 등록되어 있지 않으면 첫 동기화 이후 새 메일 재수집이 주기적으로 실행되지 않을 수 있습니다.

## CRM Google 로그인 전환

CRM 로그인용 OAuth 클라이언트는 항상 Google Cloud의 `gainge.com` 조직에 속한 프로젝트에서 관리합니다.
운영 CRM용 프로젝트 ID는 `gainge-crm-automation`입니다. 프로젝트 선택기의 **상위 항목 정보**에서
조직을 확인한 뒤 Google Auth Platform에서 기존 CRM 웹 클라이언트를 확인합니다.
새 클라이언트가 필요하면 웹 애플리케이션 유형으로 만들고 승인된 리디렉션 URI에
`https://crm.gainge.com/auth/google/redirect`를 등록합니다.
다른 CRM 환경은 해당 환경의 공개 서버 주소에 같은 경로를 붙여 등록합니다.
기존 메일·캘린더 연동이 같은 클라이언트를 사용하면 기존 리디렉션 URI도 유지합니다.

1. CRM **Admin Panel → Config Variables**에서 `AUTH_GOOGLE_CLIENT_ID`,
   `AUTH_GOOGLE_CLIENT_SECRET`, `AUTH_GOOGLE_CALLBACK_URL`을 설정하고 `AUTH_GOOGLE_ENABLED`를 켭니다.
   Google이 돌려주는 주소와 CRM 콜백 URL은 정확히 일치해야 합니다.
2. 각 대상 워크스페이스의 보안 설정에서 Google 로그인을 켭니다. 기존 회원의 CRM 이메일과
   Google 기본 이메일을 대조합니다. 이메일 대소문자는 구분하지 않습니다. 주소가 다른 회원은
   본인 확인 후 기존 CRM 계정의 주소를 맞춥니다. Gmail 또는 Google Workspace가 관리하는 주소로
   로그인하면 CRM은 기존 사용자 ID로 세션을 발급합니다.
3. 기존 관리자 세션을 열어 둔 상태에서 별도 브라우저로 관리자와 일반 회원의 Google 로그인을
   확인합니다. 기존 워크스페이스, 역할, 담당 레코드가 보이는지 확인한 뒤 **Config Variables**에서
   `AUTH_PASSWORD_ENABLED`를 끕니다. 새 세션에서 Google 로그인과 비밀번호 폼 제거를 확인합니다.
   전환 중 접근에 문제가 생기면 관리자 세션에서 이 값을 다시 켤 수 있습니다.

## EC2 자동 배포 메모

`gainge` 브랜치에 push하면 GitHub Actions의 `Deploy EC2` 워크플로우가 자동으로 실행됩니다.

자동 배포 흐름은 다음과 같습니다.

```text
gainge 브랜치에 push
-> GitHub Actions 실행
-> Docker image 빌드
-> AWS ECR에 image push
-> EC2에 SSM으로 배포 명령 실행
-> releases/<run-id>-<attempt>에 후보 파일 보관 (기존 설정 유지)
-> deploy-release.sh (배포 잠금, 실행 중 이미지·설정 보존)
-> run-upgrade.sh (Redis 사전 점검 → DB migrate, upgrade, sync, 문자 기록 연결, cron)
-> docker compose up -d
-> /healthz/ready (DB 컬럼 조회 + 캐시 쓰기·읽기), worker 실행 확인
-> 성공 시 설정 승격 / 기동 실패 시 이전 이미지·설정 복구
```

EC2 접속 후 컨테이너 확인, 로그, 수동 upgrade, 재시작 등 **원격 운영 명령**은 아래 문서를 참고하세요.

- [deploy/ec2/EC2_OPERATIONS.md](deploy/ec2/EC2_OPERATIONS.md)
- [deploy/ec2/DEPLOYMENT_AND_APIS.md](deploy/ec2/DEPLOYMENT_AND_APIS.md) — 무중단 여부, 배포 중 큐·MCP 동작, REST/GraphQL/MCP 비교

현재 push 자동 배포는 GitHub Environment `staging` 기준으로 실행됩니다. `prod`로 자동 배포하려면 `.github/workflows/deploy-ec2.yaml`의 push 기본 environment를 `prod`로 바꿔야 합니다.

### CloudFormation 스택 생성 전 확인할 것

`ExistingSubnetIds`의 첫 번째 subnet에 EC2가 생성됩니다. 이 subnet은 ECR, Secrets Manager, SSM, GitHub, Docker Compose 다운로드에 접근할 수 있어야 하므로 public subnet이거나 NAT/VPC endpoint 구성이 필요합니다. ALB는 `ExistingSubnetIds` 전체를 사용하므로 internet-facing ALB를 만들 수 있는 subnet 조합이어야 합니다.

CloudFront는 기본적으로 ALB에 HTTP로 접속합니다. CloudFront와 ALB 사이도 HTTPS로 연결하려면 아래 두 파라미터를 함께 설정합니다.

- `AlbAcmCertificateArn`: ALB 리전의 ACM 인증서 ARN
- `AlbOriginDomainName`: ALB로 CNAME/Alias 연결되어 있고 위 인증서와 일치하는 origin 도메인

CloudFront alias를 쓰는 경우 `CloudFrontAcmCertificateArn`은 반드시 `us-east-1` ACM 인증서 ARN이어야 합니다.

스택 생성 시 최소한 아래 값들은 환경에 맞게 확인합니다.

- `ProjectName`: 예 `gainge-crm`
- `Environment`: `dev`, `staging`, `prod` 중 하나
- `ExistingVpcId`: 사용할 VPC ID
- `ExistingSubnetIds`: ALB, EC2, RDS, Redis가 사용할 subnet 목록
- `OriginHeaderValue`: CloudFront가 ALB로 보낼 secret header 값
- `EncryptionKey`: `openssl rand -base64 32`로 생성한 앱 암호화 키
- `AppSecretValue`: `openssl rand -base64 32`로 생성한 앱 secret
- `AppRootVolumeSize`: EC2 루트 EBS 볼륨 크기, 기본값 `50` GiB
- `GitHubOwner`: GitHub organization 또는 owner
- `GitHubRepo`: repository 이름

`deploy/ec2/cloudformation/params.test.json`은 로컬 테스트 메모용 파일입니다. `.gitignore`에서 `**/params.*.json`을 제외하고 `params.example.json`만 허용하므로 커밋되지 않습니다.

AWS CLI로 만들 때는 CloudFormation 템플릿을 기준으로 실제 값만 넣어 실행합니다.

```bash
aws cloudformation deploy \
  --stack-name gainge-crm-staging \
  --template-file deploy/ec2/cloudformation/twenty-ec2-existing-vpc.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    ProjectName=gainge-crm \
    Environment=staging \
    ExistingVpcId=vpc-xxxxxxxx \
    ExistingSubnetIds='subnet-xxxxxxxx,subnet-yyyyyyyy' \
    AppRootVolumeSize=50 \
    OriginHeaderValue='replace-with-random-secret' \
    EncryptionKey='replace-with-openssl-rand-base64-32' \
    AppSecretValue='replace-with-openssl-rand-base64-32' \
    GitHubOwner=gaingecampus \
    GitHubRepo=twenty
```

### CloudFormation 스택 생성 후 확인할 것

`deploy/ec2/cloudformation/twenty-ec2-existing-vpc.yaml`로 생성한 RDS는 기본값이 public access 비활성화이고, DB 보안그룹도 앱 EC2에서 들어오는 PostgreSQL 접속만 허용합니다.

로컬 PC에서 RDS에 직접 접속해야 한다면 AWS 콘솔에서 아래를 추가로 설정합니다.

- RDS DB instance의 `Publicly accessible`을 `Yes`로 변경
- RDS가 사용하는 subnet이 외부에서 접근 가능한 routing 구성을 가지고 있는지 확인
- CloudFormation output의 `DatabaseSecurityGroupId` 보안그룹 inbound rule에 회사 공인 IP CIDR을 PostgreSQL `5432`로 추가

회사 IP는 예를 들어 `203.0.113.10/32`처럼 CIDR 형식으로 등록합니다. 집이나 카페 IP처럼 자주 바뀌는 주소를 열어두기보다는 회사 VPN 또는 고정 공인 IP만 허용합니다.

### GitHub Actions에 등록할 Environment variables

GitHub repository의 `Settings > Environments > staging > Variables`와
`Settings > Environments > prod > Variables`에 아래 값을 등록합니다.

- `AWS_REGION`: 예 `ap-northeast-2`
- `AWS_ROLE_ARN`: CloudFormation output의 `GitHubActionsRoleArn`
- `ECR_REPOSITORY`: CloudFormation output의 `EcrRepositoryName`
- `EC2_INSTANCE_ID`: CloudFormation output의 `AppInstanceId`
- `EC2_APP_DIR`: 선택값, 기본값은 `/opt/twenty/deploy/ec2`

현재 구조에서는 GitHub Actions Secret은 따로 필요하지 않습니다. AWS 인증은 GitHub OIDC와 `AWS_ROLE_ARN`으로 처리합니다. 나중에 Secret을 추가해야 한다면 이름을 `GITHUB_`로 시작하면 안 됩니다. GitHub Actions에서 `GITHUB_` prefix는 예약되어 있어 Secret 이름으로 사용할 수 없습니다.

CloudFormation 생성 후 Outputs에서 아래 값을 확인해 GitHub Environment variables로 옮깁니다.

- `GitHubActionsRoleArn` -> `AWS_ROLE_ARN`
- `EcrRepositoryName` -> `ECR_REPOSITORY`
- `AppInstanceId` -> `EC2_INSTANCE_ID`

`Deploy EC2` 워크플로우는 GitHub OIDC로 AWS Role을 Assume합니다. 기존
CloudFormation stack을 사용 중이라면 최신 템플릿으로 stack을 업데이트해
`GitHubActionsRole` trust policy가 `dev`, `staging`, `prod` GitHub Environment를
모두 허용하도록 반영해야 합니다. 반영되지 않은 상태에서 `environment=prod`로
수동 실행하면 `sts:AssumeRoleWithWebIdentity` 권한 오류가 발생할 수 있습니다.

### AWS Parameter Store

직접 추가해야 하는 AWS Parameter Store 값은 없습니다.

이 배포 구성은 Parameter Store가 아니라 CloudFormation과 Secrets Manager를 사용합니다.

- DB 계정과 비밀번호: Secrets Manager `/${ProjectName}/${Environment}/database`
- 앱 암호화 키와 앱 시크릿: Secrets Manager `/${ProjectName}/${Environment}/app`
- AMI ID: AWS public SSM parameter `/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64` 사용

## AI 채팅 파일 분석과 Code Interpreter / E2B

AI 채팅에 올린 파일은 타입에 따라 LLM이 읽는 방식이 다릅니다.
운영 설정은 [`GAINGE_CONTEXT.md`](GAINGE_CONTEXT.md) § 운영 설정과 같이 **Admin Panel → Config Variables**를 우선합니다.

### 파일 종류별 처리

| 파일 | 처리 방식 | 비고 |
|------|-----------|------|
| 이미지 (JPEG, PNG 등) | 모델에 **파일 자체를** 전달 (비전) | Gemini 등 멀티모달 모델 |
| PDF | 모델에 **파일 자체를** 전달 | Gemini는 `pdf` modality 지원 |
| CSV / Excel / Word 등 | 모델이 **직접 읽지 않음** | Code Interpreter 필요 |

지원되지 않는 타입은 내용 대신 아래 같은 안내 문구만 모델에 갑니다.

```text
[Attached file: … — file type is not supported for direct analysis]
```

관련 코드:

- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/utils/replace-unsupported-file-parts.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/constants/modality-to-mime-types.constant.ts`
- `packages/twenty-server/src/engine/metadata-modules/ai/ai-chat/constants/code-interpreter-mime-types.constant.ts`

### 엑셀 / CSV 분석 흐름 (Code Interpreter)

엑셀·CSV는 “모델이 표를 눈처럼 본다”가 아닙니다.

```text
사용자 파일 업로드
-> Code Interpreter가 켜져 있으면 실행 환경(/home/user/...)에 파일 배치
-> LLM(예: Gemini)이 code_interpreter 도구 호출
-> Python(pandas 등)이 파일을 읽고 계산
-> 실행 결과(출력)만 다시 LLM에 전달
-> LLM이 그 결과를 바탕으로 사용자에게 답변
```

즉 **프로그램이 파싱·분석하고, 모델은 그 결과만 받아서 설명**합니다.
Code Interpreter가 꺼져 있으면 엑셀/CSV 내용은 분석되지 않습니다.

이미지·PDF(Gemini)는 Code Interpreter와 무관하게 모델 네이티브 modality로 동작합니다.

### `CODE_INTERPRETER_TYPE` 옵션

| 값 | 용도 | 실행 위치 |
|----|------|-----------|
| `DISABLED` | 끔 (운영 기본값) | 없음 |
| `LOCAL` | 로컬 개발 전용 | 앱이 돌아가는 머신 안 (문서상 unsafe) |
| `E_2_B` | 운영 권장 | E2B 클라우드 샌드박스 |

- 로컬: `CODE_INTERPRETER_TYPE=LOCAL` 가능 (개발 `NODE_ENV` 기본값도 LOCAL)
- EC2/프로덕션: `LOCAL`은 **강제 비활성**. `E_2_B` + `E2B_API_KEY` 필요

LOCAL과 E2B의 AI 채팅 기능(CSV/엑셀 분석)은 같지만, **코드를 어디서 돌리느냐**만 다릅니다.

### 로컬에서 운영처럼 E2B 테스트

로컬도 `E_2_B`로 두면 EC2와 같은 경로로 검증할 수 있습니다. (`NODE_ENV=development`에서도 E2B 사용 가능)

1. `packages/twenty-server/.env`에 아래를 설정합니다.

```bash
CODE_INTERPRETER_TYPE=E_2_B
E2B_API_KEY=e2b_발급받은키
```

값 이름은 반드시 `E_2_B`(언더스코어 포함)입니다. `E2B`만 쓰면 인식되지 않을 수 있습니다.

2. `twenty-server`를 재시작합니다. (`yarn start` 중이라면 서버만 재시작)

3. http://localhost:3001 에서 AI 채팅을 열고 CSV 또는 Excel을 올린 뒤 분석을 요청합니다.

4. 정상이면 답변에 코드 실행 단계가 보이거나, 표 내용 요약을 합니다. 실패 시 서버 로그에서 `E2B` / `code interpreter` 관련 에러를 확인합니다.

테스트가 끝나면 로컬은 다시 `CODE_INTERPRETER_TYPE=LOCAL`로 돌려도 됩니다. (E2B 호출·과금 방지)

Admin Panel을 쓰는 로컬이라면 Config Variables에서 같은 두 키를 설정해도 됩니다. DB에 값이 있으면 `.env`보다 우선할 수 있습니다.

### E2B란?

[E2B](https://e2b.dev)는 AWS가 아니라 **별도 회사의 외부 클라우드 샌드박스 서비스**입니다.

- AI가 생성한 코드를 **격리된 임시 Linux 환경**에서 실행
- API 키로 샌드박스 생성 → 코드/파일 실행 → 결과 반환 → 환경 폐기
- ChatGPT Code Interpreter와 비슷한 역할을, 앱이 SDK로 붙일 수 있게 만든 서비스

EC2 도커에서 `E_2_B`를 쓰면:

- EC2: Twenty 앱 (API, 채팅, 파일 저장)
- E2B: 엑셀/CSV용 Python 실행 (용량·메모리·보안 격리)

EC2 안에서 무거운 분석 프로세스를 직접 돌리지 않습니다.

### AWS에는 없나?

- AWS에 “E2B”라는 서비스는 **없습니다**.
- Lambda / Fargate / Batch 등은 “코드를 따로 돌린다”는 **개념만** 비슷합니다.
- Twenty Code Interpreter 드라이버는 현재 `LOCAL` / `E_2_B` / `DISABLED`만 지원합니다. AWS 네이티브 드라이버는 없습니다.

### 운영 적용 (EC2) — Admin Panel만으로 충분

운영(EC2)에서는 **Admin Panel → Config Variables**에만 넣으면 됩니다.
docker-compose, Secrets Manager, 코드 배포를 다시 할 필요 없습니다.

| 키 | 값 |
|----|-----|
| `CODE_INTERPRETER_TYPE` | `E_2_B` |
| `E2B_API_KEY` | 발급받은 키 |

운영 EC2는 이미 `IS_CONFIG_VARIABLES_IN_DB_ENABLED=true`라서 DB에 저장된 설정이 적용됩니다.

참고:

- 값은 반드시 `E_2_B` (언더스코어 포함). `E2B`만 쓰면 인식되지 않을 수 있음
- 저장 후 바로 반영되는 편. 안 되면 서버/워커 한 번 재시작
- EC2에서 `LOCAL`은 강제 비활성 → 반드시 `E_2_B`
- 사전: [e2b.dev](https://e2b.dev) 가입 및 API 키 발급
- 적용 후: AI 채팅에서 CSV/Excel 업로드 → 분석 요청으로 확인

### 샌드박스 수명 (RUNNING이 남는 이유)

테스트 후 E2B 대시보드에 샌드박스 1개가 생성되고 계속 **RUNNING**인 것은 **원래 그런 동작**입니다.

Twenty는 채팅 **스레드(대화)마다** 샌드박스를 바로 끄지 않고 잠깐 유지합니다.
같은 대화에서 이어서 엑셀/코드 실행할 때 **다시 만들지 않고** 재사용하기 위함입니다.
그래서 업로드한 CSV가 `/home/user`에 그대로 남아 있는 것도 정상입니다.

| 경우 | 동작 |
|------|------|
| **같은 AI 채팅 스레드**에서 다시 요청 | **같은 샌드박스 재사용** (파일도 그대로) |
| **새 채팅**을 열어 요청 | **새 샌드박스** 생성 |
| 타임아웃이 지나거나 스레드 삭제 | 해제/종료 (또는 pause 후 정리) |

즉 “앱 전체에서 샌드박스 1개만 쓰는” 구조가 아니라, **대화(스레드) 단위로 1개씩** 붙습니다.

참고:

- 대시보드의 `TIMEOUT IN`(예: ~30분)은 “이 시간 동안 안 쓰면 타임아웃/일시정지” 카운트다운입니다.
- E2B에서 **Kill**을 눌러도 됩니다. 같은 스레드에서 다시 분석하면 새 샌드박스가 만들어집니다.
- 테스트만 했다면 Kill 해 두면 유휴 샌드박스 과금을 줄일 수 있습니다.
- 운영에서도 같은 방식으로, 대화가 이어지는 동안 샌드박스가 잠깐 떠 있는 게 정상입니다.

### 한 줄 요약

- **이미지/PDF(Gemini)** → 모델이 파일 직접 읽음
- **엑셀/CSV** → Python이 읽고, 모델은 결과만 받음 → 운영에서는 **E2B(외부 샌드박스)** 필요
- 운영 설정은 Admin Panel Config Variables만으로 충분 (`CODE_INTERPRETER_TYPE=E_2_B`, `E2B_API_KEY`)
- E2B는 AWS 서비스가 아님. 샌드박스는 스레드 단위로 재사용되며, 직후 RUNNING으로 남는 것이 정상

## 전체 명령 요약

```bash
git clone https://github.com/twentyhq/twenty.git
cd twenty
nvm install 24.5.0
nvm use 24.5.0
corepack enable
yarn install
bash packages/twenty-utils/setup-dev-env.sh
yarn start
npx nx command-no-deps twenty-server -- cron:register:all
```

## 장애 이메일 알림 (AX-1315)

설정 > 관리자 패널 > 시스템 지표에서 수신자를 최대 20명까지 등록하고 저장합니다.
감시 프로세스와 SMTP 설정이 준비되면 테스트 메일을 요청한 뒤 알림을 켭니다.
발송 결과의 **SMTP 접수**는 메일 서버가 접수했다는 뜻이며 최종 수신함 도착을 보장하지는 않습니다.
이메일 주소는 각각 발송하여 다른 수신자에게 주소 목록을 노출하지 않습니다.

로컬은 `yarn start`에 감시 프로세스가 포함됩니다. 이미 실행 중인 앱에 추가할 때는
`yarn workspace twenty-server alerts:monitor`를 실행합니다.
감시 프로세스는 `packages/twenty-server/.env`의 `SYSTEM_ALERT_SMTP_HOST`,
`SYSTEM_ALERT_SMTP_PORT`(기본 587), `SYSTEM_ALERT_SMTP_USER`,
`SYSTEM_ALERT_SMTP_PASSWORD`, `SYSTEM_ALERT_FROM_ADDRESS`를 사용합니다.
로컬에서는 기존 `EMAIL_SMTP_*`, `EMAIL_FROM_ADDRESS` 환경 변수도 대체값으로 사용합니다.
DB에만 저장한 이메일 설정은 감시 프로세스가 읽지 않습니다. 비밀 값은 Git에 커밋하지 않습니다.
465 포트는 TLS, 나머지는 STARTTLS 필수이며 인증서 검증을 끄지 않습니다.

운영 Compose에는 같은 이미지의 `system-alert-monitor` 서비스가 추가됩니다.
API 서비스와 감시 서비스가 `system-alerts` 영속 볼륨을 공유하고 동일한 UID로 실행합니다.
SMTP 값은 운영 env 파일에 설정한 후 감시 서비스를 재생성합니다.
감시 서비스는 API의 healthy 상태나 DB·Redis 기동에 의존하지 않으며 Redis 큐로 메일을 보내지 않습니다.
Docker 이미지 갱신과 Compose 적용이 모두 필요합니다. 설정·발송 이력은 이 볼륨을 보존해야 유지됩니다.
단일 EC2 배포 기준이며 여러 호스트의 API로 확장할 때는 공유 설정 저장소와 외부 감시로 전환해야 합니다.

API가 1분마다 지표 스냅샷을 기록하고 감시 프로세스가 1분마다 독립 점검합니다.
연속 2회 이상 감지하면 장애 메일, 연속 2회 정상 확인 후 복구 메일을 보냅니다.
장애가 지속되는 동안 같은 수신자에게 반복 발송하지 않으며 실패한 수신자는 재시도합니다.
새 수신자는 진행 중인 장애를 다음 점검에서 통지받습니다.
SMTP 접수 직후 발송 이력 기록 전에 강제 종료되면 재시도 메일이 중복될 수 있습니다.
테스트 메일 요청은 1분 간격이며 10분 내에 처리하지 못한 요청은 만료됩니다.

점검 항목: API 준비 상태, PostgreSQL·Redis·워커 상태, DB 연결 사용률 90% 이상,
DB·서버 실행 디스크 여유 10% 이하, Redis `maxmemory` 대비 사용률 90% 이상,
API CPU 90% 이상(1코어 기준), DB 볼륨 수집 실패 및 150초 이상 오래된 지표.
Redis 한도가 0이면 무제한 설정으로 취급하고 비율 경고를 계산하지 않습니다.
지표가 사라진 것을 복구로 판단하지 않습니다. 선택적 빈 큐는 워커가 없어도 허용하지만,
대기·실행 중인 작업이 있는데 워커가 없거나 큐 점검에 실패하면 장애로 판단합니다.

API 전체가 멈춰도 감시 컨테이너와 SMTP가 살아 있으면 알림을 보낼 수 있습니다.
EC2 전체 중단, 호스트 네트워크 장애, SMTP 장애까지 감시하려면 다른 호스트의 외부 모니터링이 필요합니다.
현재 기능은 그러한 외부 서비스의 설치·알림을 대체하지 않습니다.

## 입금 상태 권한 (AX-1375)

운영 기준 객체/필드는 `deposit.depositStatus`입니다. `PENDING`(대기),
`SCHEDULED`(발행 예약), `ISSUED`(발행 완료), `PAID`(입금 완료)를 사용합니다.
요청에서 말하는 발행 대기는 `PENDING`이며 운영 선택지의 명칭은 변경하지 않습니다.

- 일반 멤버(운영의 **사일사**): 신규 입금은 대기로 생성하며 대기만 선택할 수 있습니다.
  발행 완료·입금 완료의 상태는 변경하거나 비울 수 없습니다. 완료 상태를 그대로 유지한
  다른 필드 수정은 기존 권한에 따라 허용됩니다.
- **입금 관리**: 역할의 설정 권한 `입금 상태 관리`(`MANAGE_DEPOSIT_STATUS`)로 모든 상태를 변경합니다.
  전체 설정 관리자인 Admin도 이 권한을 가집니다. 일반 작업 전체 허용만으로는 부여되지 않습니다.
- 서버에서 GraphQL·REST·일괄 수정·upsert에도 제한합니다. 제한된 사용자의 일괄 upsert는
  완료 상태를 덮어쓰지 않도록 거절합니다. 내부 system 작업은 기존 동작을 유지합니다.

코드 반영 후 대상 환경에서 아래 명령을 순서대로 실행합니다. 운영에 적용할 때는 별도 배포가
필요하며, 이 명령은 사용자를 역할에 자동 할당하지 않습니다.

```bash
npx nx command-no-deps twenty-server -- sync-twenty-standard-application --workspace-id <workspace-id>
npx nx command-no-deps twenty-server -- deposit:setup-manager-role --workspace-id <workspace-id>
```

설정 → 회원 → 역할에서 입금 담당자에게 **입금 관리** 역할을 할당합니다.
설치 명령은 기존 사일사 역할과 기존 입금 관리 권한을 보존합니다. 사일사가 없는 개발 환경은
운영에서 확인한 기본 객체·작업 권한으로 생성합니다. 재실행해도 역할을 중복 생성하지 않습니다.
