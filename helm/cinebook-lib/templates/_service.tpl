{{- define "cinebook-lib.service" -}}
apiVersion: v1
kind: Service
metadata:
  name: {{ include "cinebook-lib.fullname" . }}
  labels:
    {{- include "cinebook-lib.labels" . | nindent 4 }}
spec:
  type: {{ .Values.service.type | default "ClusterIP" }}
  selector:
    {{- include "cinebook-lib.selectorLabels" . | nindent 4 }}
  ports:
    - name: http
      port: {{ .Values.service.port | default 3000 }}
      targetPort: http
      protocol: TCP
{{- end -}}
