{{- define "cinebook-lib.deployment" -}}
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "cinebook-lib.fullname" . }}
  labels:
    {{- include "cinebook-lib.labels" . | nindent 4 }}
spec:
  {{- if not (and .Values.autoscaling .Values.autoscaling.enabled) }}
  replicas: {{ .Values.replicaCount | default 1 }}
  {{- end }}
  selector:
    matchLabels:
      {{- include "cinebook-lib.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "cinebook-lib.selectorLabels" . | nindent 8 }}
    spec:
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: {{ include "cinebook-lib.name" . }}
          image: {{ include "cinebook-lib.image" . }}
          imagePullPolicy: {{ .Values.image.pullPolicy | default "IfNotPresent" }}
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop:
                - ALL
          ports:
            - name: http
              containerPort: {{ .Values.service.targetPort | default 3000 }}
              protocol: TCP
          {{- if or .Values.global.commonConfigMap (and .Values.configMap .Values.configMap.enabled) .Values.useSecret }}
          envFrom:
            {{- if .Values.global.commonConfigMap }}
            - configMapRef:
                name: {{ printf "%s-common-config" .Release.Name }}
            {{- end }}
            {{- if and .Values.configMap .Values.configMap.enabled }}
            - configMapRef:
                name: {{ include "cinebook-lib.fullname" . }}
            {{- end }}
            {{- if .Values.useSecret }}
            - secretRef:
                name: {{ .Values.global.existingSecret | default (printf "%s-secrets" .Release.Name) }}
            {{- end }}
          {{- end }}
          {{- with .Values.env }}
          env:
            {{- toYaml . | nindent 12 }}
          {{- end }}
          livenessProbe:
            httpGet:
              path: {{ .Values.probes.liveness.path | default "/health" }}
              port: http
            initialDelaySeconds: {{ .Values.probes.liveness.initialDelaySeconds | default 15 }}
            periodSeconds: {{ .Values.probes.liveness.periodSeconds | default 15 }}
            timeoutSeconds: {{ .Values.probes.liveness.timeoutSeconds | default 3 }}
            failureThreshold: {{ .Values.probes.liveness.failureThreshold | default 3 }}
          readinessProbe:
            httpGet:
              path: {{ .Values.probes.readiness.path | default "/health" }}
              port: http
            initialDelaySeconds: {{ .Values.probes.readiness.initialDelaySeconds | default 5 }}
            periodSeconds: {{ .Values.probes.readiness.periodSeconds | default 10 }}
            timeoutSeconds: {{ .Values.probes.readiness.timeoutSeconds | default 3 }}
            failureThreshold: {{ .Values.probes.readiness.failureThreshold | default 3 }}
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
{{- end -}}
