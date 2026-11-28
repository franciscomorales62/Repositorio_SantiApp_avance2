from django.conf import settings
from django.db import models
from django.db.models.functions import Lower
from django.db.models.signals import post_save
from django.dispatch import receiver


class Perfil(models.Model):
    usuario = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="perfil"
    )

    telefono = models.CharField(
        max_length=20,
        blank=True
    )

    fecha_creacion = models.DateTimeField(
        auto_now_add=True
    )

    fecha_actualizacion = models.DateTimeField(
        auto_now=True
    )

    def __str__(self):
        return f"Perfil de {self.usuario.username}"


from django.conf import settings


class PerfilProfesional(models.Model):
    usuario = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='perfil_profesional',
    )
    especialidad = models.CharField(max_length=120, blank=True, default='')
    telefono_laboral = models.CharField(max_length=30, blank=True, default='')


class Empresa(models.Model):
    razon_social = models.CharField(max_length=180)
    rut = models.CharField(max_length=10, unique=True)
    contacto = models.CharField(max_length=180)
    activa = models.BooleanField(default=True)

    class Meta:
        ordering = ('razon_social', 'id')


class VinculoEmpresa(models.Model):
    usuario = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='vinculo_empresa',
    )
    empresa = models.ForeignKey(Empresa, on_delete=models.PROTECT, related_name='vinculos_usuario')
    rut = models.CharField(max_length=10)
    correo = models.EmailField(max_length=254, null=True, editable=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('empresa', 'rut'), name='usuarios_rut_unico_por_empresa'),
            models.UniqueConstraint(fields=('empresa', 'correo'), name='usuarios_correo_unico_por_empresa'),
        ]


class IntentosAcceso(models.Model):
    usuario = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    fallidos = models.PositiveSmallIntegerField(default=0)
    bloqueado_hasta = models.DateTimeField(null=True, blank=True)


class Departamento(models.Model):
    class Codigo(models.TextChoices):
        RRHH = 'RRHH', 'Recursos Humanos'
        PREVENCION = 'PREVENCION', 'Prevención de Riesgos'
        OPERACIONES = 'OPERACIONES', 'Operaciones'
        ADMINISTRACION = 'ADMINISTRACION', 'Administración General'

    empresa = models.ForeignKey(Empresa, on_delete=models.PROTECT, related_name='departamentos')
    codigo = models.CharField(max_length=14, choices=Codigo.choices)

    class Meta:
        ordering = ('id',)
        constraints = [
            models.UniqueConstraint(fields=('empresa', 'codigo'), name='rf05_departamento_unico'),
        ]


class Carpeta(models.Model):
    departamento = models.ForeignKey(Departamento, on_delete=models.PROTECT, related_name='carpetas')
    nombre = models.CharField(max_length=120)

    class Meta:
        ordering = ('nombre', 'id')
        constraints = [
            models.UniqueConstraint(
                Lower('nombre'), 'departamento', name='rf05_carpeta_unica',
            ),
        ]


@receiver(post_save, sender=Empresa)
def crear_departamentos_empresa(sender, instance, created, raw, using, **kwargs):
    if created and not raw:
        Departamento.objects.using(using).bulk_create([
            Departamento(empresa=instance, codigo=codigo) for codigo in Departamento.Codigo.values
        ])


class Documento(models.Model):
    carpeta = models.ForeignKey(Carpeta, on_delete=models.PROTECT, related_name='documentos')
    nombre = models.CharField(max_length=180)
    tipo = models.CharField(max_length=100)
    fecha_documento = models.DateField()

    class Meta:
        ordering = ('-fecha_documento', 'id')
