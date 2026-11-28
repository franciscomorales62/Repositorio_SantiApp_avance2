from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from django.utils.functional import cached_property
from rest_framework import generics, serializers
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from .models import Carpeta, Departamento, Documento, Empresa
from .permisos_empresa import empresa_gerente, es_administrador_santi
from .views import PuedeGestionarUsuarios


class CarpetaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Carpeta
        fields = ('id', 'nombre')
        read_only_fields = ('id',)

    def save(self, **kwargs):
        departamento = kwargs['departamento'] if self.instance is None else self.instance.departamento
        try:
            with transaction.atomic():
                return super().save(**kwargs)
        except IntegrityError:
            nombre = self.validated_data.get('nombre')
            if nombre is None:
                raise
            carpetas = departamento.carpetas.filter(nombre__iexact=nombre)
            if self.instance is not None:
                carpetas = carpetas.exclude(pk=self.instance.pk)
            if carpetas.exists():
                raise serializers.ValidationError({'nombre': 'Ya existe una carpeta con ese nombre.'})
            raise


class DepartamentoSerializer(serializers.ModelSerializer):
    nombre = serializers.CharField(source='get_codigo_display', read_only=True)
    carpetas = CarpetaSerializer(many=True, read_only=True)

    class Meta:
        model = Departamento
        fields = ('id', 'codigo', 'nombre', 'carpetas')


class AlcanceEmpresa:
    permission_classes = (IsAuthenticated, PuedeGestionarUsuarios)
    pagination_class = None

    @cached_property
    def empresa(self):
        solicitante = self.request.user
        empresas = Empresa.objects.all()
        if not es_administrador_santi(solicitante):
            empresa = empresa_gerente(solicitante)
            empresas = empresas.filter(pk=empresa.pk) if empresa else empresas.none()
        return get_object_or_404(empresas, pk=self.kwargs['empresa_id'])

    @cached_property
    def departamento(self):
        return get_object_or_404(self.empresa.departamentos.all(), pk=self.kwargs['departamento_id'])


class DepartamentosView(AlcanceEmpresa, generics.ListAPIView):
    serializer_class = DepartamentoSerializer

    def get_queryset(self):
        return self.empresa.departamentos.prefetch_related('carpetas')


class CarpetasView(AlcanceEmpresa, generics.ListCreateAPIView):
    serializer_class = CarpetaSerializer

    def get_queryset(self):
        return self.departamento.carpetas.all()

    def perform_create(self, serializer):
        serializer.save(departamento=self.departamento)


class CarpetaDetalleView(AlcanceEmpresa, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = CarpetaSerializer
    http_method_names = ('get', 'patch', 'delete', 'head', 'options')

    def get_queryset(self):
        carpetas = self.departamento.carpetas.all()
        return carpetas.select_for_update() if self.request.method in ('PATCH', 'DELETE') else carpetas

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        try:
            with transaction.atomic():
                return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response({'detail': 'Solo se pueden eliminar carpetas vacías.'}, status=409)


class DocumentoSerializer(serializers.ModelSerializer):
    class Meta:
        model = Documento
        fields = ('id', 'nombre', 'tipo', 'fecha_documento')


class FiltrosDocumentosSerializer(serializers.Serializer):
    nombre = serializers.CharField(max_length=180, required=False, allow_blank=True)
    tipo = serializers.CharField(max_length=100, required=False, allow_blank=True)
    desde = serializers.DateField(required=False)
    hasta = serializers.DateField(required=False)

    def validate(self, datos):
        desde, hasta = datos.get('desde'), datos.get('hasta')
        if desde and hasta and desde > hasta:
            raise serializers.ValidationError({'hasta': 'La fecha final debe ser igual o posterior a la inicial.'})
        return datos


class DocumentosCarpetaView(AlcanceEmpresa, generics.ListAPIView):
    serializer_class = DocumentoSerializer

    def get_queryset(self):
        carpeta = get_object_or_404(self.departamento.carpetas.all(), pk=self.kwargs['carpeta_id'])
        filtros = FiltrosDocumentosSerializer(data=self.request.query_params)
        filtros.is_valid(raise_exception=True)
        campos = {
            'nombre': 'nombre__icontains', 'tipo': 'tipo__icontains',
            'desde': 'fecha_documento__gte', 'hasta': 'fecha_documento__lte',
        }
        return carpeta.documentos.filter(**{
            campos[campo]: valor for campo, valor in filtros.validated_data.items() if valor
        })
