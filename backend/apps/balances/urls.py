from django.urls import path
from .views import GroupBalanceView

urlpatterns = [
    path("groups/<uuid:group_id>/", GroupBalanceView.as_view(), name="group-balances"),
]
