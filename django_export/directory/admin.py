from django.contrib import admin
from .models import (
    AuditLog,
    City,
    Country,
    EngineerProfile,
    HireRequest,
    Project,
    Region,
    Review,
    User,
)

admin.site.register(User)
admin.site.register(Country)
admin.site.register(Region)
admin.site.register(City)
admin.site.register(EngineerProfile)
admin.site.register(Project)
admin.site.register(HireRequest)
admin.site.register(Review)
admin.site.register(AuditLog)
