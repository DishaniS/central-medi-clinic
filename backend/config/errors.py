from django.http import JsonResponse

def server_error(request):
    return JsonResponse({'detail':'The request could not be completed. Please try again later.','code':'server_error'},status=500)
