from django.db import migrations, models

# O que já fechou fica com o IVA de hoje da empresa: é com ele que o neto aparecia até agora.
LLENAR = """
update documento d set iva = e.iva
  from empresa e
 where e.id = d.empresa_id and d.cerrado is not null and d.tipo <> 'CONTEO';
"""


class Migration(migrations.Migration):

    dependencies = [
        ("servidor", "0009_recuerdo"),
    ]

    operations = [
        migrations.AddField(
            model_name="documento",
            name="iva",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=5, null=True),
        ),
        migrations.RunSQL(LLENAR, migrations.RunSQL.noop),
        migrations.AddConstraint(
            model_name="documento",
            constraint=models.CheckConstraint(
                condition=models.Q(("cerrado__isnull", True), ("tipo", "CONTEO"), ("iva__isnull", False), _connector="OR"),
                name="documento_iva",
            ),
        ),
    ]
