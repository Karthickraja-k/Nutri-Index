/* NutriIndex Razorpay fallback stub — loaded when CDN checkout.js is unreachable */
(function(){
  if(window.Razorpay) return;
  window.Razorpay = function(opts){
    this.options = opts || {};
    this.open = function(){
      console.error('Razorpay SDK unavailable — payment cannot be processed offline.');
      if(opts.modal && typeof opts.modal.ondismiss === 'function') {
        setTimeout(function(){ opts.modal.ondismiss(); }, 500);
      }
      if(typeof window.alert === 'function') {
        window.alert('Payment requires internet connection. Please check your network and try again.');
      }
    };
  };
  console.warn('Razorpay: using NutriIndex offline fallback stub (vendor/checkout.js)');
})();
