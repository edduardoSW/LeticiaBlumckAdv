(function () {
  'use strict';

  const idElement = document.querySelector('meta[name="google-analytics-id"]');
  const measurementId = idElement?.content.trim().toUpperCase() || '';
  const isConfigured = /^G-[A-Z0-9]+$/.test(measurementId) && measurementId !== 'G-XXXXXXXXXX';

  if (!isConfigured) {
    console.info('[Google Analytics] Informe o ID de medição em index.html para ativar o GA4.');
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () {
    window.dataLayer.push(arguments);
  };

  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    send_page_view: true
  });

  const loader = document.createElement('script');
  loader.async = true;
  loader.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(loader);

  function track(eventName, parameters) {
    window.gtag('event', eventName, parameters || {});
  }

  document.addEventListener('click', function (event) {
    const link = event.target.closest('a');
    if (!link) return;

    const href = link.getAttribute('href') || '';
    const label = link.textContent.trim().replace(/\s+/g, ' ').slice(0, 100);

    if (/^(https?:\/\/)?(wa\.me|api\.whatsapp\.com)\//i.test(href)) {
      track('click_whatsapp', {
        link_url: link.href,
        link_text: label,
        location: link.classList.contains('wa-float-btn') ? 'floating_button' : 'page_content'
      });
      return;
    }

    if (href === '#agendamento') {
      track('select_content', {
        content_type: 'scheduling_cta',
        item_id: label || 'agendamento'
      });
    }
  });

  const appointmentForm = document.getElementById('appointmentForm');
  if (appointmentForm) {
    let formStarted = false;

    appointmentForm.addEventListener('input', function () {
      if (formStarted) return;
      formStarted = true;
      track('form_start', { form_id: 'appointmentForm' });
    }, { once: true });

    appointmentForm.addEventListener('submit', function () {
      const service = appointmentForm.querySelector('[name="service"], #realServiceSelect');

      track('form_submit', {
        form_id: 'appointmentForm',
        service: service?.value || 'nao_informado'
      });
    });
  }
})();
